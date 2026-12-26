/** Comparable form of a text: no accents, lowercase. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Unique value of a tag: no whitespace, lowercase, no accents. "Le  Soir" -> "lesoir". */
export function tagValue(label: string): string {
  return fold(label).replace(/\s+/g, "");
}

/** Title reduced to its letters and digits (any script), to compare titles between sites. */
export function titleKey(title: string): string {
  return fold(title)
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
