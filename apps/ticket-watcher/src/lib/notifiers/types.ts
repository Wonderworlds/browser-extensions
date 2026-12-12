import type { ChannelId, Channels } from "@/lib/model";

export type AlertKind = "available" | "blocked" | "reminder" | "test";

/** One alert, already localized: the same content goes to every channel. */
export interface Alert {
  kind: AlertKind;
  watcherId: string | null;
  title: string;
  message: string;
  /** Page the alert is about; opened by the channel's action button. */
  url: string;
  /** Label of the action button ("Open the page"). */
  actionLabel: string;
}

/** The part of `fetch` the extension uses (easy to fake in tests). */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** What a channel needs from its environment, injectable in tests. */
export interface NotifierDeps {
  fetch: FetchLike;
  /** Shows the alert on this computer (notification + optional sound). */
  showDesktop: (alert: Alert, sound: boolean) => Promise<void>;
}

/** Strategy pattern for notification channels: add one by implementing this interface. */
export interface Notifier {
  readonly id: ChannelId;
  /** Enabled and fully configured. */
  isReady(channels: Channels): boolean;
  send(alert: Alert, channels: Channels, deps: NotifierDeps): Promise<void>;
}

export class ChannelError extends Error {
  constructor(channel: ChannelId, detail: string) {
    super(`${channel}: ${detail}`);
    this.name = "ChannelError";
  }
}
