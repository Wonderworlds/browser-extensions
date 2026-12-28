import { useStorageItem } from "@repo/extension-kit/react";
import { useMemo, useState } from "react";
import type { Library } from "@/lib/model";
import { type PanelView, panelView } from "@/lib/storage";
import { chooseTab, viewOf } from "./panel-list";

/** Type and filters of the panel: changed at once, then stored for the next page. */
export function usePanelView(listId: string, library: Library, siteId: string | null) {
  const [stored, save] = useStorageItem(panelView);
  const [draft, setDraft] = useState<PanelView | null>(null);
  const { view, chosen } = useMemo(
    () => viewOf(draft ?? stored, listId, library, siteId),
    [draft, stored, listId, library, siteId],
  );
  const change = (part: Partial<PanelView>) => {
    const next = { ...view, ...part };
    setDraft(next);
    void save(next);
  };
  const choose = (tab: string, part: Partial<PanelView> = {}) =>
    change({ ...part, ...chooseTab(library, siteId, tab) });
  return { view, chosen, change, choose };
}
