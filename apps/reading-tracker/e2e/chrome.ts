import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { Driver, FrameName } from "./driver";
import { byText, until } from "./driver";

interface Target {
  targetId: string;
  type: string;
  url: string;
}
interface CdpMessage {
  id?: number;
  method?: string;
  sessionId?: string;
  result?: unknown;
  error?: { message: string };
  params?: Record<string, unknown>;
}

/**
 * Chrome DevTools Protocol over a pipe: the only way to load an unpacked extension headless.
 * `opera`: the build for Opera, in the same Chromium, where it has no `chrome.sidePanel` either.
 */
export async function launchChrome(
  extension: string,
  name: "chrome" | "opera" = "chrome",
  language = "en",
): Promise<Driver> {
  const profile = await mkdtemp(join(tmpdir(), "reading-tracker-"));
  const child = spawn(
    process.env["CHROME"] ?? "google-chrome",
    [
      "--headless=new",
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profile}`,
      "--window-size=1280,860",
      `--lang=${language}`,
      "about:blank",
    ],
    {
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
      env: { ...process.env, LANGUAGE: language },
    },
  );
  const input = child.stdio[3] as Writable;
  const output = child.stdio[4] as Readable;
  const waiting = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  const sessions = new Map<string, string>();
  const errors: string[] = [];
  let lastId = 0;
  let buffer = "";

  const onEvent = ({ method, params }: CdpMessage) => {
    if (method === "Runtime.exceptionThrown") {
      const details = params?.["exceptionDetails"] as {
        exception?: { description?: string };
        text: string;
        url?: string;
      };
      errors.push(`${details.exception?.description ?? details.text}`);
    }
    if (method === "Runtime.consoleAPICalled" && params?.["type"] === "error") {
      const args = params["args"] as { value?: unknown; description?: string }[];
      errors.push(args.map((arg) => arg.value ?? arg.description).join(" "));
    }
  };
  output.on("data", (data: Buffer) => {
    buffer += data.toString();
    for (let end = buffer.indexOf("\0"); end >= 0; end = buffer.indexOf("\0")) {
      const message = JSON.parse(buffer.slice(0, end)) as CdpMessage;
      buffer = buffer.slice(end + 1);
      const waiter = message.id === undefined ? undefined : waiting.get(message.id);
      if (!waiter || message.id === undefined) {
        onEvent(message);
        continue;
      }
      waiting.delete(message.id);
      if (message.error) {
        waiter.reject(new Error(message.error.message));
      } else {
        waiter.resolve(message.result);
      }
    }
  });
  const send = <T>(method: string, params: object = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      lastId += 1;
      waiting.set(lastId, { resolve: resolve as (value: unknown) => void, reject });
      input.write(`${JSON.stringify({ id: lastId, method, params, sessionId })}\0`);
    });

  const targets = async () =>
    (await send<{ targetInfos: Target[] }>("Target.getTargets", { filter: [{}] })).targetInfos;
  const attach = async (targetId: string) => {
    const known = sessions.get(targetId);
    if (known) {
      return known;
    }
    const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    sessions.set(targetId, sessionId);
    await send("Runtime.enable", {}, sessionId).catch(() => {});
    return sessionId;
  };
  const evaluate = async <T>(sessionId: string, expression: string): Promise<T> => {
    const answer = await send<{
      result: { value: T };
      exceptionDetails?: { exception?: { description?: string }; text: string };
    }>(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true, userGesture: true },
      sessionId,
    );
    if (answer.exceptionDetails) {
      throw new Error(
        answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text,
      );
    }
    return answer.result.value;
  };

  const { id } = await send<{ id: string }>("Extensions.loadUnpacked", { path: extension });
  const root = `chrome-extension://${id}`;
  const pageTarget = await until("first tab", async () =>
    (await targets()).find((target) => target.type === "page" && target.url === "about:blank"),
  );
  const page = await attach(pageTarget.targetId);
  await send("Page.enable", {}, page);
  const worker = await until("service worker", async () =>
    (await targets()).find((t) => t.type === "service_worker" && t.url.startsWith(root)),
  );
  await attach(worker.targetId);

  const frameSession = async (name: FrameName) => {
    const frame = (await targets()).find(
      (target) => target.type === "iframe" && target.url.startsWith(`${root}/${name}.html`),
    );
    return frame ? attach(frame.targetId) : null;
  };
  const inFrame = async <T>(name: FrameName, expression: string) => {
    const session = await frameSession(name);
    return session ? evaluate<T>(session, expression) : undefined;
  };
  const sidePanel = async () =>
    (await targets()).find(
      ({ type, url }) =>
        type !== "iframe" && type !== "tab" && url.startsWith(`${root}/panel.html`),
    );
  const goto = async (url: string) => {
    await send("Page.navigate", { url }, page);
    await until(`load ${url}`, () => evaluate(page, "document.readyState === 'complete'"));
  };

  return {
    name,
    goto,
    url: () => evaluate(page, "location.href"),
    page: (expression) => evaluate(page, expression),
    frame: inFrame,
    drag: async (find, from, to) => {
      const box = await evaluate<{ x: number; y: number; width: number } | null>(
        page,
        `(() => { const e = ${find}; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, width: b.width }; })()`,
      );
      if (!box) {
        return false;
      }
      const mouse = (type: string, part: number, buttons: number) =>
        send(
          "Input.dispatchMouseEvent",
          { type, x: box.x + box.width * part, y: box.y, button: "left", buttons, clickCount: 1 },
          page,
        );
      await mouse("mousePressed", from, 1);
      await mouse("mouseMoved", (from + to) / 2, 1);
      await mouse("mouseMoved", to, 1);
      await mouse("mouseReleased", to, 0);
      return true;
    },
    clickIn: async (name, find, { ctrl = false } = {}) => {
      if (name === "page") {
        // A real click: the content script ignores those made by scripts.
        const at = await evaluate<{ x: number; y: number } | null>(
          page,
          `(() => { const e = ${find}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
        );
        const event = { ...at, button: "left", clickCount: 1, modifiers: ctrl ? 2 : 0 };
        for (const type of at ? ["mousePressed", "mouseReleased"] : []) {
          await send("Input.dispatchMouseEvent", { type, ...event }, page);
        }
        return at !== null;
      }
      const click = `(() => { const e = ${find}; if (!e) return false; e.scrollIntoView?.({ block: "nearest" }); ${
        ctrl
          ? 'e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }))'
          : 'for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) e.dispatchEvent(new (type[0] === "p" ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, button: 0 })); e.click()'
      }; return true; })()`;
      return (await inFrame(name, click)) === true;
    },
    icon: async () => {
      const current = await evaluate<string>(page, "location.href");
      const tab = (await targets()).find((t) => t.type === "tab" && t.url === current);
      await send("Extensions.triggerAction", { id, targetId: tab?.targetId });
    },
    allow: async () => {},
    openOptions: (hash) => goto(`${root}/options.html${hash}`),
    tabCount: async () => (await targets()).filter((target) => target.type === "page").length,
    hasSidePanel: async () => (await sidePanel()) !== undefined,
    clickInSidePanel: async (label) => {
      const panel = await sidePanel();
      return (
        panel !== undefined &&
        evaluate<boolean>(
          await attach(panel.targetId),
          `(() => { const e = ${byText(label)}; e?.click(); return Boolean(e); })()`,
        )
      );
    },
    undock: () =>
      until("undock", async () => {
        if (name === "opera") {
          return inFrame<boolean>(
            "panel",
            `(() => { const e = ${byText("Détacher")}; e?.click(); return Boolean(e); })()`,
          );
        }
        const panel = await sidePanel();
        const button = byText("Détacher");
        return (
          panel &&
          evaluate(
            await attach(panel.targetId),
            `(() => { const e = ${button}; if (!e) return false; setTimeout(() => e.click()); return true; })()`,
          )
        );
      }),
    closeOthers: async () => {
      for (const { type, targetId } of await targets()) {
        if (type === "page" && targetId !== pageTarget.targetId) {
          await send("Target.closeTarget", { targetId });
        }
      }
    },
    shot: async (path) => {
      const { data } = await send<{ data: string }>("Page.captureScreenshot", {}, page);
      await Bun.write(path, Buffer.from(data, "base64"));
    },
    errors: async () => errors,
    close: async () => {
      const closed = new Promise((resolve) => child.once("exit", resolve));
      await send("Browser.close").catch(() => {});
      await Promise.race([closed, Bun.sleep(3_000)]);
      await rm(profile, { recursive: true, force: true }).catch(() => {});
    },
  };
}
