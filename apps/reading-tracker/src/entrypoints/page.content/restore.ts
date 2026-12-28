import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { scrollForRatio } from "@/lib/page/follow";
import type { Zone } from "@/lib/page/zone";
import { isDisplayed, isLoaded, scrollerOf, spanOf, viewOf } from "./geometry";

/** Scrolls to a saved position. Images load late and move everything: corrected until stable. */

const STEP_MS = 200;
const STABLE_STEPS = 6;
const MAX_MS = 12_000;
/** Beyond, an image that is still not loaded will not be waited for. */
const IMAGE_MS = 6_000;

export interface Destination {
  page: number | null;
  ratio: number | null;
}

export interface Restorer {
  scrollTo(destination: Destination): void;
  stop(): void;
}

/** Distance to the destination; null when it does not exist (yet). */
function distance(zone: Zone, { page, ratio }: Destination): { by: number; ready: boolean } | null {
  const view = viewOf(scrollerOf(zone.element));
  if (page !== null && zone.images.length > 0) {
    const image = zone.images[Math.max(1, page) - 1];
    return image && isDisplayed(image)
      ? { by: spanOf(image).top - view.top, ready: isLoaded(image) }
      : null;
  }
  return ratio === null
    ? null
    : { by: scrollForRatio(spanOf(zone.element), view, ratio), ready: true };
}

/** Moves closer to the destination. true when nothing moves any more. */
function approach(zone: Zone, destination: Destination, by: number): boolean {
  if (Math.abs(by) <= 2) {
    return true;
  }
  (scrollerOf(zone.element) ?? window).scrollBy({ top: by, behavior: "instant" });
  // At the bottom of the page, the destination can stay out of reach.
  return Math.abs((distance(zone, destination)?.by ?? 0) - by) < 1;
}

export function createRestorer(
  ctx: ContentScriptContext,
  getZone: () => Zone | null,
  onChange: (active: boolean) => void,
): Restorer {
  let timer: number | null = null;

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
      onChange(false);
    }
  };

  // The user takes over: never pull the page back.
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"] as const) {
    ctx.addEventListener(window, type, stop, { capture: true, passive: true });
  }

  return {
    stop,
    scrollTo(destination) {
      stop();
      if (destination.page === null && destination.ratio === null) {
        return;
      }
      const startedAt = Date.now();
      let stable = 0;
      const step = () => {
        const elapsed = Date.now() - startedAt;
        const zone = getZone();
        const to = zone && distance(zone, destination);
        if (zone && to) {
          stable = approach(zone, destination, to.by) ? stable + 1 : 0;
        }
        const isThere = stable >= STABLE_STEPS && (to?.ready || elapsed > IMAGE_MS);
        if (isThere || elapsed > MAX_MS) {
          stop();
        }
      };
      onChange(true);
      timer = ctx.setInterval(step, STEP_MS);
      step();
    },
  };
}
