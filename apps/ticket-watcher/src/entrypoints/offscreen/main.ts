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

const tick = () => {
  messaging.sendMessage("tick", { at: Date.now() }).catch((error: unknown) => {
    log.debug("tick not delivered", error);
  });
};
let timer = setInterval(tick, TICK_MS);

// Faster while a fast refresh runs (reloads every 0.5 s need a finer clock).
messaging.onMessage("setTickRate", ({ ms }) => {
  clearInterval(timer);
  timer = setInterval(tick, ms);
  return true;
});

messaging.onMessage("playSound", async ({ kind }) => {
  await playAlert(new AudioContext(), kind);
  return true;
});
