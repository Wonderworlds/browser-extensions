import type { Span } from "@/lib/page/follow";

/** Measures of the page, in window coordinates. */

export function spanOf(element: Element): Span {
  const { top, bottom } = element.getBoundingClientRect();
  return { top, bottom };
}

/** The element that scrolls the reading area; null: the window. */
export function scrollerOf(element: Element): Element | null {
  for (let e: Element | null = element; e; e = e.parentElement) {
    if (e === document.body || e === document.documentElement) {
      return null;
    }
    if (e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 100) {
      const { overflowY } = getComputedStyle(e);
      if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
        return e;
      }
    }
  }
  return null;
}

/** Part of the window in which the reading area is visible. */
export function viewOf(scroller: Element | null): Span {
  const height = window.innerHeight;
  if (!scroller) {
    return { top: 0, bottom: height };
  }
  const { top, bottom } = spanOf(scroller);
  return { top: Math.max(0, top), bottom: Math.min(height, bottom) };
}

/** Really displayed: hidden pages have no box. */
export const isDisplayed = (element: Element): boolean => {
  const { width, height } = element.getBoundingClientRect();
  return width > 2 && height > 2;
};

export const isLoaded = (image: Element | undefined): boolean =>
  !(image instanceof HTMLImageElement) || (image.complete && image.naturalWidth > 2);
