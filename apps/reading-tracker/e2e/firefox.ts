import type { Driver, FrameName } from "./driver";
import { byText, until } from "./driver";

const ADDON = "reading-tracker@extensions.local";
const WIDGET = "reading-tracker_extensions_local-browser-action";
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

type ElementRef = { [ELEMENT]: string };

/** Firefox through geckodriver. Optional permissions are granted without showing the prompt. */
export async function launchFirefox(archive: string): Promise<Driver> {
  const port = 4_500 + Math.floor(Math.random() * 1_000);
  const gecko = Bun.spawn(["geckodriver", "--port", String(port), "--allow-system-access"], {
    stdout: "ignore",
    stderr: "ignore",
  });
  const root = `http://127.0.0.1:${port}`;
  await until("geckodriver", () => fetch(`${root}/status`).then((answer) => answer.ok));
  const call = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const answer = await fetch(root + path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const { value } = (await answer.json()) as { value: { error?: string; message?: string } | T };
    if (value && typeof value === "object" && "error" in value && value.error) {
      throw new Error(`${value.error}: ${value.message}`);
    }
    return value as T;
  };
  const stop = async () => {
    try {
      gecko.kill();
      await Bun.sleep(200);
    } catch {
      // Not allowed: see below.
    }
    if (gecko.exitCode === null && gecko.signalCode === null) {
      // Firefox installed as a snap: only a process of the same snap may stop it.
      Bun.spawnSync(["snap", "run", "--shell", "firefox.geckodriver", "-c", `kill ${gecko.pid}`]);
    }
  };
  let base = "";
  const cmd = <T>(method: string, path: string, body?: object) =>
    call<T>(method, base + path, body);
  const run = <T>(script: string, args: unknown[] = []) =>
    cmd<T>("POST", "/execute/sync", { script, args });
  const context = (name: "chrome" | "content") => cmd("POST", "/moz/context", { context: name });
  const inChrome = async <T>(script: string) => {
    await context("chrome");
    try {
      return await run<T>(script);
    } finally {
      await context("content");
    }
  };

  try {
    const session = await call<{ sessionId: string }>("POST", "/session", {
      capabilities: {
        alwaysMatch: {
          "moz:firefoxOptions": {
            args: ["-headless", "-width", "1280", "-height", "900"],
            prefs: {
              "extensions.webextOptionalPermissionPrompts": false,
              "devtools.console.stdout.content": false,
            },
          },
        },
      },
    });
    base = `/session/${session.sessionId}`;
    const addon = Buffer.from(await Bun.file(archive).arrayBuffer()).toString("base64");
    await cmd("POST", "/moz/addon/install", { addon, temporary: true });
  } catch (error) {
    await cmd("DELETE", "").catch(() => {});
    await stop();
    throw error;
  }
  await inChrome(`CustomizableUI.addWidgetToArea(${JSON.stringify(WIDGET)}, "nav-bar")`);
  const extensionRoot = await inChrome<string>(
    `return WebExtensionPolicy.getByID(${JSON.stringify(ADDON)}).getURL("")`,
  );

  /** Runs `work` inside a frame of the extension, found among the frames of the page. */
  const withFrame = async <T>(name: FrameName, work: () => Promise<T>): Promise<T | undefined> => {
    await cmd("POST", "/frame", { id: null });
    try {
      for (let index = 0; index < 4; index += 1) {
        try {
          await cmd("POST", "/frame", { id: index });
        } catch {
          return undefined;
        }
        if (
          (await run<string>("return location.href")).startsWith(`${extensionRoot}${name}.html`)
        ) {
          return await work();
        }
        await cmd("POST", "/frame", { id: null });
      }
      return undefined;
    } finally {
      await cmd("POST", "/frame", { id: null }).catch(() => {});
    }
  };
  const click = async (find: string, ctrl: boolean) => {
    const element = await run<ElementRef | null>(
      `const e = ${find}; e?.scrollIntoView({ block: "nearest" }); return e ?? null`,
    );
    if (!element) {
      return false;
    }
    // Unlike a mouse, the click aims inside the frame, even hidden and not at its size yet.
    const place = () =>
      run<string>("return [arguments[0].getBoundingClientRect().top, innerHeight].join()", [
        element,
      ]);
    const before = await place();
    await Bun.sleep(60);
    if ((await place()) !== before) {
      return false;
    }
    if (!ctrl) {
      await cmd("POST", `/element/${element[ELEMENT]}/click`, {});
      return true;
    }
    const pause = { type: "pause" };
    await cmd("POST", "/actions", {
      actions: [
        {
          type: "key",
          id: "keyboard",
          actions: [
            { type: "keyDown", value: "\uE009" },
            pause,
            pause,
            pause,
            { type: "keyUp", value: "\uE009" },
          ],
        },
        {
          type: "pointer",
          id: "mouse",
          actions: [
            pause,
            { type: "pointerMove", origin: element, x: 0, y: 0 },
            { type: "pointerDown", button: 0 },
            { type: "pointerUp", button: 0 },
          ],
        },
      ],
    });
    return true;
  };

  return {
    name: "firefox",
    goto: (url) => cmd("POST", "/url", { url }),
    url: () => cmd("GET", "/url"),
    page: (expression) => run(`return (${expression})`),
    frame: (name, expression) => withFrame(name, () => run(`return (${expression})`)),
    drag: async (find, from, to) => {
      const box = await cmd<{ x: number; y: number; width: number } | null>(
        "POST",
        "/execute/sync",
        {
          script: `const e = ${find}; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, width: b.width };`,
          args: [],
        },
      );
      if (!box) {
        return false;
      }
      const move = (part: number) => ({
        type: "pointerMove",
        duration: 50,
        x: Math.round(box.x + box.width * part),
        y: Math.round(box.y),
      });
      await cmd("POST", "/actions", {
        actions: [
          {
            type: "pointer",
            id: "mouse",
            actions: [
              move(from),
              { type: "pointerDown", button: 0 },
              move((from + to) / 2),
              move(to),
              { type: "pointerUp", button: 0 },
            ],
          },
        ],
      });
      return true;
    },
    clickIn: async (name, find, { ctrl = false } = {}) =>
      (name === "page"
        ? await click(find, ctrl)
        : await withFrame(name, () => click(find, ctrl))) === true,
    icon: async () => {
      const [x, y] = await inChrome<[number, number]>(
        `const node = document.getElementById(${JSON.stringify(WIDGET)}); const box = (node.querySelector("toolbarbutton") || node).getBoundingClientRect(); return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]`,
      );
      await context("chrome");
      await cmd("POST", "/actions", {
        actions: [
          {
            type: "pointer",
            id: "mouse",
            actions: [
              { type: "pointerMove", x, y },
              { type: "pointerDown", button: 0 },
              { type: "pointerUp", button: 0 },
            ],
          },
        ],
      });
      await context("content");
    },
    allow: async () => {
      const main = await cmd<string>("GET", "/window");
      const allowed = await until("permission window", async () => {
        for (const handle of await cmd<string[]>("GET", "/window/handles")) {
          await cmd("POST", "/window", { handle });
          if ((await cmd<string>("GET", "/url")).startsWith(`${extensionRoot}grant.html`)) {
            await until("permission button", () => click(byText("Autoriser", "button"), false));
            return true;
          }
        }
        return false;
      }).finally(() => cmd("POST", "/window", { handle: main }));
      return allowed;
    },
    openOptions: (hash) => cmd("POST", "/url", { url: `${extensionRoot}options.html${hash}` }),
    tabCount: async () => (await cmd<string[]>("GET", "/window/handles")).length,
    hasSidePanel: async () => false,
    clickInSidePanel: async () => false,
    undock: () =>
      until("undock", async () => {
        const item = byText("Détacher");
        if (!(await withFrame("panel", () => run(`return Boolean(${item})`)))) {
          await withFrame("panel", () => click(byText("Plus d’actions"), false));
        }
        return withFrame("panel", () => click(item, false));
      }),
    closeOthers: async () => {
      const main = await cmd<string>("GET", "/window");
      for (const handle of await cmd<string[]>("GET", "/window/handles")) {
        if (handle !== main) {
          await cmd("POST", "/window", { handle });
          await cmd("DELETE", "/window");
        }
      }
      await cmd("POST", "/window", { handle: main });
    },
    shot: async (path) => {
      const data = await cmd<string>("GET", "/screenshot");
      await Bun.write(path, Buffer.from(data, "base64"));
    },
    errors: async () => {
      const all = await inChrome<string[]>(
        `return Services.console.getMessageArray().filter((m) => m instanceof Ci.nsIScriptError && !(m.flags & 1) && String(m.sourceName).startsWith("moz-extension:")).map((m) => m.errorMessage + " @ " + m.sourceName.split("/").slice(3).join("/") + ":" + m.lineNumber)`,
      );
      // Firefox says so when the user leaves a page during a message: nothing is lost.
      // "inactive": the page left is kept in memory for the back button.
      const left =
        /Promise resolved (after context unloaded|while context is inactive)|Promise rejected after context unloaded: Actor 'Conduits' destroyed/;
      return all.filter((text) => !left.test(text));
    },
    close: async () => {
      await cmd("DELETE", "").catch(() => {});
      await stop();
    },
  };
}
