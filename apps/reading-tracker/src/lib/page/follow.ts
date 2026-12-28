/** Maths of the reading position. All coordinates are relative to the window, in pixels. */

export interface Span {
  top: number;
  bottom: number;
}

export interface Reading {
  /** From 1; 0 for a text. */
  page: number;
  pages: number;
  /** Part of the reading area already displayed, from 0 to 1. */
  ratio: number;
  atEnd: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Bottom of the window over the height of the area: 1 when its end is visible. */
export function readRatio(zone: Span, view: Span): number {
  const height = zone.bottom - zone.top;
  return height > 0 ? clamp((view.bottom - zone.top) / height, 0, 1) : 0;
}

/** Distance to scroll to display again the position saved with `readRatio`. */
export function scrollForRatio(zone: Span, view: Span, ratio: number): number {
  const wanted = zone.top + clamp(ratio, 0, 1) * (zone.bottom - zone.top);
  return wanted - view.bottom;
}

/** Page (from 1) at the middle of the window. Between two pages: the one just read. */
export function currentPage(pages: readonly Span[], view: Span): number {
  const middle = (view.top + view.bottom) / 2;
  const after = pages.findIndex((page) => page.top > middle);
  return after < 0 ? pages.length : Math.max(1, after);
}

/** Pixels that can remain under the window: margins, rounding, a small footer of the reader. */
const endMargin = (view: Span) => clamp((view.bottom - view.top) * 0.05, 8, 60);

/** The end of the area is displayed. An area scrolled out of the window counts too. */
export const isEndVisible = (zone: Span, view: Span): boolean =>
  zone.bottom > zone.top && zone.bottom <= view.bottom + endMargin(view);

export interface StripState {
  zone: Span;
  view: Span;
  pages: readonly Span[];
  /** The last page has its real size: before, the end is not where it seems to be. */
  lastLoaded: boolean;
  /** Pages announced by the reader, when it only creates the visible ones. */
  announced: { page: number; pages: number } | null;
}

/** Long strip and texts: everything is in one column that scrolls. */
export function readStrip({ zone, view, pages, lastLoaded, announced }: StripState): Reading {
  const more = announced && announced.pages > pages.length ? announced : null;
  const page = pages.length === 0 ? 0 : currentPage(pages, view);
  return {
    page: more?.page ?? page,
    pages: more?.pages ?? pages.length,
    ratio: more ? more.page / more.pages : readRatio(zone, view),
    atEnd: lastLoaded && isEndVisible(zone, view) && (!more || more.page === more.pages),
  };
}

/** Readers that display one page at a time. */
export function readPaged(page: number, pages: number): Reading {
  return { page, pages, ratio: pages > 0 ? page / pages : 0, atEnd: pages > 0 && page >= pages };
}

/** Time spent at the end before the chapter counts as read. */
const DWELL_MS = 700;
/** Nothing had to be scrolled: opening the page is not reading it. */
const SHORT_DWELL_MS = 4_000;

export interface EndState {
  /** Visible time spent at the end so far. */
  dwell: number;
  done: boolean;
}

export const NO_END: EndState = { dwell: 0, done: false };

/** Called at each measure. `elapsed`: visible time since the last one. */
export function nextEnd(
  state: EndState,
  { atEnd, moved, elapsed }: { atEnd: boolean; moved: boolean; elapsed: number },
): EndState {
  if (state.done || !atEnd) {
    return state.done ? state : NO_END;
  }
  const dwell = state.dwell + Math.max(0, elapsed);
  return { dwell, done: dwell >= (moved ? DWELL_MS : SHORT_DWELL_MS) };
}

/** Worth sending again. */
export function hasMoved(before: Reading | null, after: Reading): boolean {
  return (
    before === null ||
    before.page !== after.page ||
    before.pages !== after.pages ||
    Math.abs(before.ratio - after.ratio) >= 0.01
  );
}
