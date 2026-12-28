import { defineValidatedItem } from "@repo/extension-kit/storage";
import { z } from "@/lib/zod";
import { undoSchema } from "../commands";

/** Storage used by the background only. `session` items are lost when the browser is closed. */

const MAX_UNDO = 20;
const MAX_TOKENS = 200;
const MAX_SEPARATED = 2_000;

export const undoItem = defineValidatedItem("session:undo", {
  /** The lists changed together, each with its own undo. */
  schema: z.array(
    z.object({
      id: z.string(),
      changes: z.array(z.object({ listId: z.string(), undo: undoSchema })),
    }),
  ),
  fallback: [],
});

/** false until the tab states left by the previous browser session are cleared. */
export const startedItem = defineValidatedItem("session:started", {
  schema: z.boolean(),
  fallback: false,
});

/** Questions already answered or closed, by tab id: see the tokens of pages.ts. */
export const dismissedItem = defineValidatedItem("session:dismissed", {
  schema: z.record(z.string(), z.array(z.string())),
  fallback: {},
});

export const noZoneItem = defineValidatedItem("session:noZone", {
  schema: z.array(z.string()),
  fallback: [],
});

/** Works whose page was already read for their number of chapters, by address. */
export const learnedItem = defineValidatedItem("session:learned", {
  schema: z.array(z.string()),
  fallback: [],
});

/** "It is another work": pairs that are never compared again. */
export const separatedItem = defineValidatedItem("local:separated", {
  schema: z.array(z.object({ workId: z.string(), siteId: z.string(), key: z.string() })),
  fallback: [],
  version: 1,
});

export const MAX_LEARNED = 1_000;
const last = <T>(items: readonly T[], max: number): T[] => items.slice(-max);

export const lastUndos = <T>(items: readonly T[]) => last(items, MAX_UNDO);
export const lastTokens = <T>(items: readonly T[]) => last(items, MAX_TOKENS);
export const lastSeparated = <T>(items: readonly T[]) => last(items, MAX_SEPARATED);
