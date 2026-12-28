import { useMemo, useState } from "react";
import type { Library, Work } from "@/lib/model";
import type { GroupBy } from "@/lib/storage";
import { toggle } from "./library-view";
import { findPlace, pagesOf, sectionsOf } from "./work-sections";

/** Work to open; its section is null until it is known. */
export type WantedOpen = { id: string; key: string | null } | null;

/** Pages of sections, the place of the open work in them, and the sections that are folded. */
export function useSections(
  works: readonly Work[],
  library: Library,
  groupBy: GroupBy,
  wantedPage: number,
  [wanted, setOpen]: readonly [WantedOpen, (wanted: WantedOpen) => void],
) {
  const [closed, setClosed] = useState<readonly string[]>([]);
  const pages = useMemo(
    () => pagesOf(sectionsOf(works, library, groupBy)),
    [works, library, groupBy],
  );
  const place = useMemo(() => findPlace(pages, wanted), [pages, wanted]);
  // An open work is never hidden, wherever it was opened from.
  const folded = closed.filter((key) => key !== place?.key);
  const keys = pages.flat().map((section) => section.key);
  const allFolded = keys.length > 0 && keys.every((key) => folded.includes(key));
  return {
    pages,
    // The page follows the open work: changing its saga or its volume moves it.
    page: place?.page ?? Math.min(wantedPage, pages.length - 1),
    place,
    folded,
    allFolded,
    onFold: (key: string) => {
      setClosed(toggle(folded, key));
      if (key === place?.key) {
        setOpen(null);
      }
    },
    onFoldAll: () => {
      setClosed(allFolded ? [] : [...new Set(keys)]);
      setOpen(null);
    },
    unfoldAll: () => setClosed([]),
  };
}
