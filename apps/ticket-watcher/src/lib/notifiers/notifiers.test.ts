import { describe, expect, mock, test } from "bun:test";
import type { Channels } from "@/lib/model";
import { dispatchAlert, NOTIFIERS } from "./index";
import { buildNtfyRequest } from "./ntfy";
import { buildTelegramRequest } from "./telegram";
import type { Alert, FetchLike, NotifierDeps } from "./types";

const config: Channels = {
  desktop: { enabled: true, sound: false },
  ntfy: { enabled: true, server: "https://ntfy.sh/", topic: "tw-secret", urgent: true },
  telegram: { enabled: true, token: "123456:ABCdefGHIjklMNOpqrSTUvwxYZ-123456", chatId: "42" },
};

const alert: Alert = {
  kind: "available",
  watcherId: "w1",
  title: "Billet disponible !",
  message: "Concert — Réserver",
  url: "https://www.ticketmaster.fr/fr/manifestation/x",
  actionLabel: "Ouvrir la page",
};

const body = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, unknown>;

describe("ntfy", () => {
  test("posts JSON to the server root, urgent with an open action", () => {
    const [url, init] = buildNtfyRequest(alert, config.ntfy);
    expect(url).toBe("https://ntfy.sh");
    expect(body(init)).toMatchObject({
      topic: "tw-secret",
      title: "Billet disponible !",
      priority: 5,
      click: alert.url,
      actions: [{ action: "view", label: "Ouvrir la page", url: alert.url }],
    });
  });

  test("blocked alerts are high, not urgent; tests are default", () => {
    expect(body(buildNtfyRequest({ ...alert, kind: "blocked" }, config.ntfy)[1])["priority"]).toBe(
      4,
    );
    expect(body(buildNtfyRequest({ ...alert, kind: "test" }, config.ntfy)[1])["priority"]).toBe(3);
  });
});

describe("telegram", () => {
  test("sends to the bot with an open button", () => {
    const [url, init] = buildTelegramRequest(alert, config.telegram);
    expect(url).toBe(`https://api.telegram.org/bot${config.telegram.token}/sendMessage`);
    expect(body(init)).toMatchObject({
      chat_id: "42",
      reply_markup: { inline_keyboard: [[{ text: "Ouvrir la page", url: alert.url }]] },
    });
  });

  test("no button for local pages (Telegram refuses them)", () => {
    const [, init] = buildTelegramRequest(
      { ...alert, url: "http://localhost:4321/" },
      config.telegram,
    );
    expect(body(init)["reply_markup"]).toBeUndefined();
  });
});

describe("dispatchAlert", () => {
  const ok = () => Promise.resolve(new Response("{}", { status: 200 }));

  test("sends on every ready channel and reports each one", async () => {
    const fetch = mock<FetchLike>(ok);
    const showDesktop = mock<NotifierDeps["showDesktop"]>(() => Promise.resolve());
    const deliveries = await dispatchAlert(alert, config, { fetch, showDesktop });
    expect(deliveries.map((d) => [d.channel, d.ok])).toEqual([
      ["desktop", true],
      ["ntfy", true],
      ["telegram", true],
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(showDesktop).toHaveBeenCalledWith(alert, false);
  });

  test("a failing channel does not stop the others, and never leaks the token", async () => {
    const fetch = mock<FetchLike>((url) =>
      Promise.resolve(new Response("", { status: url.includes("telegram") ? 401 : 200 })),
    );
    const deliveries = await dispatchAlert(alert, config, {
      fetch,
      showDesktop: () => Promise.reject(new Error("no notifications")),
    });
    expect(deliveries.map((d) => d.ok)).toEqual([false, true, false]);
    const telegram = deliveries.find((d) => d.channel === "telegram");
    expect(telegram?.error).toBe("telegram: HTTP 401");
    expect(JSON.stringify(deliveries)).not.toContain(config.telegram.token);
  });

  test("channels that are off or incomplete are skipped", async () => {
    const off: Channels = {
      desktop: { enabled: false, sound: true },
      ntfy: { ...config.ntfy, topic: "" },
      telegram: { ...config.telegram, enabled: false },
    };
    expect(NOTIFIERS.filter((n) => n.isReady(off))).toHaveLength(0);
    expect(
      await dispatchAlert(alert, off, { fetch: ok, showDesktop: () => Promise.resolve() }),
    ).toEqual([]);
  });
});
