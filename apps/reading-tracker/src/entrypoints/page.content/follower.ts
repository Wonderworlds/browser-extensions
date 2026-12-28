import type { ContentScriptContext } from "wxt/utils/content-script-context";
import {
  type EndState,
  hasMoved,
  isEndVisible,
  NO_END,
  nextEnd,
  type Reading,
  readPaged,
  readStrip,
  type Span,
} from "@/lib/page/follow";
import type { PageIndicator } from "@/lib/page/numbers";
import { type FoundIndicator, findIndicator, readIndicator, type Zone } from "@/lib/page/zone";
import { isDisplayed, isLoaded, scrollerOf, spanOf, viewOf } from "./geometry";

/** Follows the reading of one chapter while the tab is visible. */

const TICK_MS = 1_000;
const SCROLL_MS = 250;
const SEND_MS = 2_000;
/** Searching the page again for its reading area or its page number is slow. */
const SEARCH_MS = 3_000;

export interface Chapter {
  url: string;
  /** Changes with the chapter, not with the page of a paged reader. */
  identity: string;
  number: number | null;
  zone: Zone | null;
}

export interface FollowerOptions {
  /** Finds the reading area again, when the site replaced it. */
  findZone: () => Zone | null;
  onProgress: (url: string, reading: Reading, end: boolean) => void;
}

export interface Follower {
  setChapter(chapter: Chapter): void;
  setEnabled(enabled: boolean): void;
  /** Ignores the scrolling done by the extension. */
  setHeld(held: boolean): void;
  /** Sends the last position before the page goes away. */
  flush(): void;
  zone(): Zone | null;
}

interface Measure {
  reading: Reading;
  paged: boolean;
}

/** One page at a time, or two side by side; null when the pages are in a strip. */
function measurePaged(
  { images }: Zone,
  view: Span,
  announced: PageIndicator | null,
): Measure | null {
  const displayed = images.filter(isDisplayed);
  const last = displayed.at(-1);
  const pages = Math.max(announced?.pages ?? 0, images.length);
  if (!last || displayed.length > 2 || pages <= displayed.length) {
    return null;
  }
  const reading = readPaged(announced?.page ?? images.indexOf(last) + 1, pages);
  // A tall page scrolls: its bottom must be seen too.
  const isBottom = isLoaded(last) && isEndVisible(spanOf(last), view);
  return { reading: { ...reading, atEnd: reading.atEnd && isBottom }, paged: true };
}

function measureStrip(
  { element, images }: Zone,
  view: Span,
  announced: PageIndicator | null,
): Measure {
  const pages = images.map(spanOf);
  const [first] = pages;
  const last = pages.at(-1);
  const lastLoaded = !last || isLoaded(images.at(-1)) || last.bottom - last.top >= 100;
  // Notes or comments can follow the images in the same element: the last image is the end.
  const zone = first && last ? { top: first.top, bottom: last.bottom } : spanOf(element);
  return { reading: readStrip({ zone, view, pages, lastLoaded, announced }), paged: false };
}

export function createFollower(ctx: ContentScriptContext, options: FollowerOptions): Follower {
  let chapter: Chapter | null = null;
  let enabled = false;
  let held = false;
  let moved = false;
  let end: EndState = NO_END;
  let latest: Reading | null = null;
  let sent: Reading | null = null;
  let sentAt = 0;
  let measuredAt = 0;
  let searchedZoneAt = 0;
  let searchedIndicatorAt = 0;
  let indicator: FoundIndicator | null = null;
  /** "5 / 20" in chapter 5: its page, or the counter of chapters. */
  let isDoubtful = false;

  const reset = () => {
    moved = isDoubtful = false;
    end = NO_END;
    latest = sent = indicator = null;
    sentAt = measuredAt = searchedZoneAt = searchedIndicatorAt = 0;
  };

  const currentZone = (now: number): Zone | null => {
    const zone = chapter?.zone ?? null;
    const isAlive = zone?.element.isConnected && zone.images.every((image) => image.isConnected);
    if (chapter && !isAlive && now - searchedZoneAt > SEARCH_MS) {
      searchedZoneAt = now;
      chapter.zone = options.findZone() ?? (zone?.element.isConnected ? zone : null);
    }
    return chapter?.zone?.element.isConnected ? chapter.zone : null;
  };

  /** "3 / 20" displayed by the reader. The element is kept: its text changes. */
  const currentIndicator = (now: number): FoundIndicator | null => {
    const number = chapter?.number ?? null;
    if (indicator?.element.isConnected) {
      const value = readIndicator(indicator.element, null);
      if (value) {
        indicator = { ...value, element: indicator.element };
        return indicator;
      }
    }
    indicator = null;
    if (now - searchedIndicatorAt > SEARCH_MS) {
      searchedIndicatorAt = now;
      indicator = findIndicator(document, number);
      isDoubtful = indicator === null && findIndicator(document, null) !== null;
    }
    return indicator;
  };

  const read = (zone: Zone, now: number): Measure => {
    const announced = zone.images.length > 0 ? currentIndicator(now) : null;
    const view = viewOf(scrollerOf(zone.element));
    const measured = measurePaged(zone, view, announced) ?? measureStrip(zone, view, announced);
    // The only image may be one page among others: the "next" button will tell.
    return isDoubtful && zone.images.length === 1
      ? { ...measured, reading: { ...measured.reading, atEnd: false } }
      : measured;
  };

  const send = (reading: Reading, isEnd: boolean, now: number) => {
    if (chapter) {
      sent = reading;
      sentAt = now;
      options.onProgress(chapter.url, reading, isEnd);
    }
  };

  const measure = () => {
    if (!enabled || held || end.done || document.visibilityState !== "visible") {
      measuredAt = 0;
      return;
    }
    const now = Date.now();
    const zone = currentZone(now);
    if (!zone) {
      return;
    }
    const elapsed = measuredAt === 0 ? 0 : Math.min(now - measuredAt, 2 * TICK_MS);
    measuredAt = now;
    const { reading, paged } = read(zone, now);
    // Another page is displayed: read further, even without scrolling. A reader that loads one
    // document per page starts beyond the first one.
    moved ||= paged && (reading.page > 1 || (latest !== null && latest.page !== reading.page));
    latest = reading;
    end = nextEnd(end, { atEnd: reading.atEnd, moved, elapsed });
    if (end.done) {
      send(reading, true, now);
    } else if (moved && hasMoved(sent, reading) && now - sentAt >= SEND_MS) {
      send(reading, false, now);
    }
  };

  const flush = () => {
    if (enabled && !end.done && moved && latest && hasMoved(sent, latest)) {
      send(latest, false, Date.now());
    }
  };

  // Capture: the scroll of an inner element does not bubble.
  ctx.addEventListener(
    document,
    "scroll",
    (event) => {
      const { target } = event;
      const element = chapter?.zone?.element;
      const isReading =
        target === document || (target instanceof Node && element && target.contains(element));
      if (!enabled || held || !isReading) {
        return;
      }
      moved = true;
      if (Date.now() - measuredAt >= SCROLL_MS) {
        measure();
      }
    },
    { capture: true, passive: true },
  );
  ctx.setInterval(measure, TICK_MS);
  ctx.addEventListener(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flush();
    }
    measuredAt = 0;
  });
  ctx.addEventListener(window, "pagehide", flush);

  return {
    setChapter(next) {
      if (chapter?.identity !== next.identity) {
        reset();
      }
      chapter = { ...next };
    },
    setEnabled(value) {
      enabled = value;
    },
    setHeld(value) {
      held = value;
    },
    flush,
    zone: () => currentZone(Date.now()),
  };
}
