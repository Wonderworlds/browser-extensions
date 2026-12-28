import { useStorageItem } from "@repo/extension-kit/react";
import { useEffect, useState } from "react";
import { type LibraryView, libraryView, MAX_COLUMNS } from "@/lib/storage";

/** How the library is displayed: changed at once, then stored. */
export function useLibraryView() {
  const [stored, save] = useStorageItem(libraryView);
  const [draft, setDraft] = useState<LibraryView | null>(null);
  const view = draft ?? stored;
  const change = (part: Partial<LibraryView>) => {
    const next = { ...view, ...part };
    setDraft(next);
    void save(next);
  };
  return [view, change] as const;
}

const CARD_WIDTH = 224;
const GAP = 12;

/** Narrower, the text of a card would not fit. */
export const columnsIn = (width: number): number =>
  Math.min(MAX_COLUMNS, Math.max(1, Math.floor((width + GAP) / (CARD_WIDTH + GAP))));

/** Cards that fit in a row of the element that receives `ref`. */
export function useColumnsThatFit() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, most: width ? columnsIn(width) : MAX_COLUMNS };
}
