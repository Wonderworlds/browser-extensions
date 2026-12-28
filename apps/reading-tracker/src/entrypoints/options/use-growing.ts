import { useEffect, useRef, useState } from "react";

const STEP = 80;

/**
 * Number of rows to render: more are added when the end of the list comes near, so that a library
 * of thousands of works is displayed at once. `resetKey` starts again from the first rows.
 */
export function useGrowing(total: number, resetKey: string) {
  const [state, setState] = useState({ key: resetKey, count: STEP });
  const count = Math.min(total, state.key === resetKey ? state.count : STEP);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = end.current;
    if (!element || count >= total) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState({ key: resetKey, count: count + STEP });
        }
      },
      { rootMargin: "1200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [count, total, resetKey]);

  return { count, end };
}
