import { useStorageItem } from "@repo/extension-kit/react";
import { useMemo, useState } from "react";
import type { Library } from "@/lib/model";
import { type PanelView, panelView } from "@/lib/storage";
import { viewOf } from "./panel-list";

/** Type and filters of the panel: changed at once, then stored for the next page. */
export function usePanelView(listId: string, library: Library) {
  const [stored, save] = useStorageItem(panelView);
  const [draft, setDraft] = useState<PanelView | null>(null);
  const view = useMemo(
    () => viewOf(draft ?? stored, listId, library),
    [draft, stored, listId, library],
  );
  const change = (part: Partial<PanelView>) => {
    const next = { ...view, ...part };
    setDraft(next);
    void save(next);
  };
  return [view, change] as const;
}
