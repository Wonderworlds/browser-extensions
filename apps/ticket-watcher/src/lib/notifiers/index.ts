import type { Channels, Delivery } from "@/lib/model";
import { ntfyNotifier } from "./ntfy";
import { telegramNotifier } from "./telegram";
import type { Alert, Notifier, NotifierDeps } from "./types";

export type { Alert, AlertKind, FetchLike, Notifier, NotifierDeps } from "./types";

const desktopNotifier: Notifier = {
  id: "desktop",
  isReady: ({ desktop }) => desktop.enabled,
  send: (alert, channels, deps) => deps.showDesktop(alert, channels.desktop.sound),
};

/** Every channel, in display order. */
export const NOTIFIERS: readonly Notifier[] = [desktopNotifier, ntfyNotifier, telegramNotifier];

/** Per-channel timeout: a slow channel must never delay the others. */
export const SEND_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Sends `alert` on every ready channel in parallel and reports how each one went. */
export async function dispatchAlert(
  alert: Alert,
  channels: Channels,
  deps: NotifierDeps,
  notifiers: readonly Notifier[] = NOTIFIERS,
  clock: () => number = () => performance.now(),
): Promise<Delivery[]> {
  const ready = notifiers.filter((notifier) => notifier.isReady(channels));
  return Promise.all(
    ready.map(async (notifier): Promise<Delivery> => {
      const start = clock();
      try {
        await withTimeout(notifier.send(alert, channels, deps), SEND_TIMEOUT_MS);
        return { channel: notifier.id, ok: true, ms: Math.round(clock() - start), error: null };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          channel: notifier.id,
          ok: false,
          ms: Math.round(clock() - start),
          error: message.slice(0, 300),
        };
      }
    }),
  );
}
