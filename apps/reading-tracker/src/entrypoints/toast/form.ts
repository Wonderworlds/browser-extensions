import { chapterNumber, webUrl } from "@/lib/model";
import type { Picked, PickTarget } from "@/lib/tab-state";

/** Texts typed in the toast, before validation. */
export interface WorkFields {
  title: string;
  chapter: string;
  total: string;
  cover: string;
}

/** "10,5" and "10.5" are both accepted; empty means unknown. */
export function parseChapter(text: string): number | null | "invalid" {
  const clean = text.trim().replace(",", ".");
  if (!clean) {
    return null;
  }
  const parsed = chapterNumber.safeParse(Number(clean));
  return parsed.success ? parsed.data : "invalid";
}

export type FieldError = "title" | "chapter" | "total" | "cover";

export interface WorkValues {
  title: string;
  chapter: number | null;
  total: number | null;
  cover: string | null;
}

export function parseFields(
  fields: WorkFields,
): { ok: true; values: WorkValues } | { ok: false; error: FieldError } {
  const title = fields.title.trim().slice(0, 500);
  const chapter = parseChapter(fields.chapter);
  const total = parseChapter(fields.total);
  const cover = fields.cover.trim();
  if (!title) {
    return { ok: false, error: "title" };
  }
  if (chapter === "invalid") {
    return { ok: false, error: "chapter" };
  }
  if (total === "invalid") {
    return { ok: false, error: "total" };
  }
  if (cover && !webUrl.safeParse(cover).success) {
    return { ok: false, error: "cover" };
  }
  return { ok: true, values: { title, chapter, total, cover: cover || null } };
}

/** Value of the element targeted in the page; null when it does not contain what was wanted. */
export function pickedValue(picked: Picked): string | null {
  switch (picked.target) {
    case "title":
      return picked.text.trim() || null;
    case "cover":
      return picked.image;
    case "chapter":
    case "total":
      return picked.number === null ? null : String(picked.number);
    case "zone":
      return null;
  }
}

const SAVED: readonly PickTarget[] = ["title", "chapter"];

/** The targeted element is used for the whole site, unless the user then typed something else. */
export function shouldSavePick(picked: Picked | null, fields: Partial<WorkFields>): boolean {
  if (!picked || !SAVED.includes(picked.target)) {
    return false;
  }
  const value = pickedValue(picked);
  return value !== null && fields[picked.target as keyof WorkFields]?.trim() === value;
}
