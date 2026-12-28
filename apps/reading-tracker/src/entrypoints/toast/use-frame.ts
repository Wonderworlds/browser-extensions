import { type RefObject, useEffect, useState } from "react";

/** Tells the page how high the frame must be, after each change of layout. */
export function useReportedHeight(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const report = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      // "*": the page's origin is unknown here, and a height reveals nothing.
      window.parent.postMessage({ source: "reading-tracker", height }, "*");
    };
    const observer = new ResizeObserver(report);
    observer.observe(element);
    // A resize is only told when the frame is drawn, which browsers may suspend.
    const changes = new MutationObserver(report);
    changes.observe(element, { childList: true, subtree: true, characterData: true });
    report();
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, [ref]);
}

export const AUTO_CLOSE_MS = 8_000;

/** Closes a message after a while, except while the user points at it or is in another tab. */
export function useAutoClose(active: boolean, close: () => void) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(document.visibilityState === "hidden");

  useEffect(() => {
    const update = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const running = active && !hovered && !focused && !hidden;
  useEffect(() => {
    if (running) {
      const timer = setTimeout(close, AUTO_CLOSE_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [running, close]);

  return {
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}
