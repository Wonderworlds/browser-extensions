import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PageAnalysis, Selectors } from "@/lib/model";
import { readAddress } from "@/lib/page/address";
import { isBetter, isSettled, type PageReading, pageUrl, readPage } from "@/lib/page/analyse";
import { imageUrl, textOf } from "@/lib/page/dom";
import { findZone, type Zone } from "@/lib/page/zone";

/** Reads the page when it is ready, again when it changes, and says when there is news. */

const STEP_MS = 250;
/** The page stopped changing for that long. */
const QUIET_MS = 300;
/** Same, when something is still missing. */
const LONG_QUIET_MS = 1_500;
const MAX_WAIT_MS = 6_000;
/** An application keeps the previous content for a moment after an address change. */
const CHANGE_WAIT_MS = 600;
const IMPROVE_STEP_MS = 1_200;
const IMPROVE_MS = 25_000;
const MAX_IMPROVEMENTS = 6;

export interface ReaderOptions {
  selectors: () => Promise<Selectors>;
  /** `first`: a new address. Otherwise the same page, better understood. */
  onRead: (reading: PageReading, first: boolean) => void;
}

/** Recognises the content of the previous chapter, still displayed. */
function signature(zone: Zone | null): string | null {
  const [image] = zone?.images ?? [];
  return image ? imageUrl(image, location.href) : zone ? textOf(zone.element, 200) : null;
}

/** 404, or a protection page (403, 429, 503) that will be replaced by the real one. */
function loadStatus(): number {
  const [entry] = performance.getEntriesByType("navigation");
  return entry && "responseStatus" in entry ? Number(entry.responseStatus) : 0;
}

export function createReader(ctx: ContentScriptContext, { selectors, onRead }: ReaderOptions) {
  const loadedUrl = pageUrl(location.href);
  const status = loadStatus();
  let current: PageReading | null = null;
  let chosen: Selectors = {};
  let changedAt = Date.now();
  let isDirty = true;
  let timer: number | null = null;

  const markDirty = () => {
    changedAt = Date.now();
    isDirty = true;
  };
  const observer = new MutationObserver(markDirty);
  // The size of an image is known when it is loaded.
  ctx.addEventListener(document, "load", markDirty, { capture: true });
  ctx.onInvalidated(() => observer.disconnect());

  const read = (): PageReading => {
    isDirty = false;
    const reading = readPage(document, location.href, chosen);
    const { analysis } = reading;
    const isGone = (status === 404 || status === 410) && analysis.url === loadedUrl;
    return isGone && !analysis.hasZone
      ? { ...reading, analysis: { ...analysis, missing: true } }
      : reading;
  };

  const stop = () => {
    observer.disconnect();
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const isBlocked = ({ url, hasZone }: PageAnalysis) =>
    url === loadedUrl && !hasZone && [403, 429, 503].includes(status);

  /** Watches the page for a while: covers, lists and pages often come later. */
  const improve = () => {
    const startedAt = Date.now();
    let count = 0;
    timer = ctx.setInterval(() => {
      if (isDirty) {
        const next = read();
        if (current && isBetter(current.analysis, next.analysis)) {
          current = next;
          count += 1;
          onRead(next, false);
        }
      }
      if (Date.now() - startedAt > IMPROVE_MS || count >= MAX_IMPROVEMENTS) {
        stop();
      }
    }, IMPROVE_STEP_MS);
  };

  const accept = (reading: PageReading) => {
    stop();
    current = reading;
    if (!isBlocked(reading.analysis)) {
      onRead(reading, true);
    }
    observer.observe(document, { childList: true, subtree: true });
    improve();
  };

  return {
    /** The reading area again, when the site replaced it. */
    findZone: () => findZone(document, location.href, readAddress(location.href), chosen.zone),

    /** Waits for the page to be ready, then reads it. */
    async start(isChange: boolean) {
      stop();
      const url = pageUrl(location.href);
      const previous = isChange ? signature(current?.zone ?? null) : null;
      const before = current?.analysis;
      chosen = await selectors();
      if (ctx.isInvalid || pageUrl(location.href) !== url) {
        return; // Changed again meanwhile: another start is coming.
      }
      stop();
      const startedAt = Date.now();
      markDirty();
      observer.observe(document, { childList: true, subtree: true });
      let reading: PageReading | null = null;
      const isStale = ({ analysis, zone }: PageReading) =>
        previous !== null &&
        signature(zone) === previous &&
        (analysis.key !== before?.key || analysis.chapter !== before.chapter);

      const isReady = (candidate: PageReading, quiet: number, elapsed: number) => {
        if (elapsed < (isChange ? CHANGE_WAIT_MS : 0) || isStale(candidate)) {
          return false;
        }
        const { kind, hasZone, missing } = candidate.analysis;
        // A chapter without its reading area: wait, the user would be told for nothing.
        const canStop =
          document.readyState === "complete" && (kind !== "chapter" || hasZone || missing);
        return isSettled(candidate.analysis) || (canStop && quiet >= LONG_QUIET_MS);
      };

      timer = ctx.setInterval(() => {
        const now = Date.now();
        const quiet = now - changedAt;
        const elapsed = now - startedAt;
        const isLate = elapsed >= MAX_WAIT_MS;
        if (quiet < QUIET_MS && !isLate) {
          return;
        }
        reading = isDirty || !reading ? read() : reading;
        if (isLate || isReady(reading, quiet, elapsed)) {
          accept(reading);
        }
      }, STEP_MS);
    },

    /** Reads now, whatever the state of the page. */
    async refresh(): Promise<PageReading> {
      chosen = await selectors();
      current = read();
      return current;
    },
  };
}
