import type { Channels } from "@/lib/model";
import { type Alert, ChannelError, type Notifier } from "./types";

/** ntfy priorities: 5 = urgent (bypasses Do Not Disturb on Android), 4 = high. */
const PRIORITY = { urgent: 5, high: 4, default: 3 } as const;

/**
 * Builds the publish request. JSON is posted to the server root (not headers): headers only
 * carry ASCII, titles are French.
 */
export function buildNtfyRequest(alert: Alert, config: Channels["ntfy"]): [string, RequestInit] {
  const priority =
    alert.kind === "test"
      ? PRIORITY.default
      : config.urgent && alert.kind !== "blocked"
        ? PRIORITY.urgent
        : PRIORITY.high;
  const body = {
    topic: config.topic,
    title: alert.title,
    message: alert.message,
    priority,
    tags: [alert.kind === "blocked" ? "warning" : "tickets"],
    click: alert.url,
    actions: [{ action: "view", label: alert.actionLabel, url: alert.url, clear: true }],
  };
  return [
    config.server.replace(/\/+$/, ""),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  ];
}

export const ntfyNotifier: Notifier = {
  id: "ntfy",
  isReady: ({ ntfy }) => ntfy.enabled && ntfy.topic.length > 0,
  async send(alert, channels, deps) {
    const response = await deps.fetch(...buildNtfyRequest(alert, channels.ntfy));
    if (!response.ok) {
      throw new ChannelError("ntfy", `HTTP ${response.status}`);
    }
  },
};
