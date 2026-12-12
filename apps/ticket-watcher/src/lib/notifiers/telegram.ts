import type { Channels } from "@/lib/model";
import { type Alert, ChannelError, type Notifier } from "./types";

export const TELEGRAM_API = "https://api.telegram.org";

/** Telegram refuses buttons pointing to local addresses. */
function isPublicUrl(url: string): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    return (
      (protocol === "https:" || protocol === "http:") &&
      !/^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(hostname) &&
      !hostname.endsWith(".localhost") &&
      !hostname.endsWith(".test")
    );
  } catch {
    return false;
  }
}

export function buildTelegramRequest(
  alert: Alert,
  config: Channels["telegram"],
): [string, RequestInit] {
  const body: Record<string, unknown> = {
    chat_id: config.chatId,
    text: `${alert.title}\n${alert.message}\n${alert.url}`,
    link_preview_options: { is_disabled: true },
    disable_notification: alert.kind === "test",
  };
  if (isPublicUrl(alert.url)) {
    body["reply_markup"] = { inline_keyboard: [[{ text: alert.actionLabel, url: alert.url }]] };
  }
  return [
    `${TELEGRAM_API}/bot${config.token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  ];
}

export const telegramNotifier: Notifier = {
  id: "telegram",
  isReady: ({ telegram }) =>
    telegram.enabled && telegram.token.length > 0 && telegram.chatId.length > 0,
  async send(alert, channels, deps) {
    const response = await deps.fetch(...buildTelegramRequest(alert, channels.telegram));
    if (!response.ok) {
      // Never echo the request: its URL holds the bot token.
      throw new ChannelError("telegram", `HTTP ${response.status}`);
    }
  },
};
