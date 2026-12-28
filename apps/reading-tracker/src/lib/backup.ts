import { z } from "@/lib/zod";
import { mergeLibraries } from "./commands";
import { type Library, librarySchema } from "./model";
import { type Settings, settingsSchema } from "./storage";

/** The exported file: everything the extension knows, to move it to another browser. */

export const BACKUP_FORMAT = "reading-tracker";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

const headerSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().positive(),
});

const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  library: librarySchema,
  /** Less important than the library: unreadable settings do not prevent the import. */
  settings: settingsSchema.nullable().catch(null),
});
export type Backup = z.infer<typeof backupSchema>;

export function createBackup(library: Library, settings: Settings, now: Date): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    library,
    settings,
  };
}

/** "reading-tracker-2026-03-07.json", in the user's time zone. */
export function backupFileName(now: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `reading-tracker-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

export type BackupError = "tooLarge" | "notJson" | "otherFile" | "newerVersion" | "damaged";
export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; error: BackupError };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function parseBackup(text: string): ParsedBackup {
  const json = parseJson(text.replace(/^\uFEFF/, ""));
  if (json === undefined) {
    return { ok: false, error: "notJson" };
  }
  const header = headerSchema.safeParse(json);
  if (!header.success) {
    return { ok: false, error: "otherFile" };
  }
  if (header.data.version > BACKUP_VERSION) {
    return { ok: false, error: "newerVersion" };
  }
  try {
    const backup = backupSchema.parse(json);
    const { works } = backup.library;
    // Works are looked up by their id: "constructor" would be found in any object.
    const isSound = Object.entries(works).every(([key, { id }]) => key === id && !(id in {}));
    return isSound ? { ok: true, backup } : { ok: false, error: "damaged" };
  } catch {
    return { ok: false, error: "damaged" }; // `originSchema` throws on a text that is not a URL.
  }
}

export async function readBackup(file: Blob): Promise<ParsedBackup> {
  return file.size > MAX_BACKUP_BYTES
    ? { ok: false, error: "tooLarge" }
    : parseBackup(await file.text());
}

export interface ImportSummary {
  /** Works in the file. */
  works: number;
  /** Works that a merge adds to the library. */
  added: number;
  /** Works of the library that a merge changes. */
  updated: number;
  sites: number;
}

/** What merging the file would do, shown before applying it. */
export function summarizeImport(library: Library, file: Library): ImportSummary {
  const merged = Object.entries(mergeLibraries(library, file).works);
  const known = merged.flatMap(([id, work]) => {
    const mine = library.works[id];
    return mine ? [{ mine, work }] : [];
  });
  return {
    works: Object.keys(file.works).length,
    added: merged.length - known.length,
    updated: known.filter(({ mine, work }) => JSON.stringify(mine) !== JSON.stringify(work)).length,
    sites: file.sites.length,
  };
}
