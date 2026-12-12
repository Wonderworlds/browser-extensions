import { createLogger } from "@repo/extension-kit/logger";
import { messaging } from "@/lib/protocol";
import { playAlert } from "@/lib/sound";

/**
 * Offscreen document: the watchers' clock. Timers of hidden tabs are throttled (down to one
 * per minute) and `alarms` cannot fire more than twice a minute; this hidden extension page
 * ticks every second and wakes the service worker, which decides what is due.
 * It also plays the alert sound, which a service worker cannot do.
 */
const log = createLogger("offscreen");
const TICK_MS = 1_000;

setInterval(() => {
  messaging.sendMessage("tick", { at: Date.now() }).catch((error: unknown) => {
    log.debug("tick not delivered", error);
  });
}, TICK_MS);

messaging.onMessage("playSound", async ({ kind }) => {
  await playAlert(new AudioContext(), kind);
  return true;
});
