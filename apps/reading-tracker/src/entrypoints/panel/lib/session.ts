import { z } from "@/lib/zod";
import { importListSchema } from "./import-review";

/**
 * The frame of the panel is created again when the page changes. The import in progress is kept
 * for the tab, so that the lists of several pages can be added up.
 */
const KEY = "import";
const MAX_AGE = 15 * 60_000;
const draftSchema = z.object({ at: z.number(), lists: z.array(importListSchema) });
export type ImportDraft = z.infer<typeof draftSchema>;

export function readDraft(now = Date.now()): ImportDraft | null {
  try {
    const draft = draftSchema.parse(JSON.parse(sessionStorage.getItem(KEY) ?? "null"));
    return now - draft.at < MAX_AGE && draft.lists.length > 0 ? draft : null;
  } catch {
    return null; // Nothing stored, or storage refused by the browser in a frame.
  }
}

export function writeDraft(lists: ImportDraft["lists"], now = Date.now()): void {
  try {
    if (lists.length === 0) {
      sessionStorage.removeItem(KEY);
    } else {
      sessionStorage.setItem(KEY, JSON.stringify({ at: now, lists }));
    }
  } catch {
    // The import still works, but only until the page changes.
  }
}
