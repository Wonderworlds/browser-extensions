import { getPath, parseDate } from "./items";
import type { RollingParam } from "./model";

/** Requests a page makes, and their JSON: pure helpers for the expert editor and the checks. */

const DATE_VALUE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

const dayStart = (day: string) => {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date).getTime();
};

/** The URL with each rolling date parameter set to today + its offset (local dates). */
export function applyRolling(url: string, rolling: readonly RollingParam[], now: number): string {
  if (rolling.length === 0) {
    return url;
  }
  const parsed = new URL(url);
  const today = new Date(now);
  for (const { param, offsetDays } of rolling) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays);
    parsed.searchParams.set(param, localDay(day));
  }
  return parsed.toString();
}

/**
 * Date parameters ("start=2026-12-07&end=2026-12-14") as rolling ones that keep the same span
 * from today: the first becomes today, the others keep their distance to it.
 */
export function suggestRolling(url: string): RollingParam[] {
  let params: [string, string][];
  try {
    params = [...new URL(url).searchParams.entries()];
  } catch {
    return [];
  }
  const dates = params.filter(([, value]) => DATE_VALUE.test(value));
  const first = dates[0];
  if (!first) {
    return [];
  }
  const origin = dayStart(first[1]);
  return dates.map(([param, value]) => ({
    param,
    offsetDays: Math.round((dayStart(value) - origin) / DAY_MS),
  }));
}

export type CurlResult = { ok: true; url: string } | { ok: false; error: "noUrl" | "notGet" };

/**
 * Keeps only the URL of a "Copy as cURL" command: cookies, tokens and other headers are
 * dropped (the check runs in the tab, which already has them). Only GET is accepted.
 */
const WRITE_FLAGS = /^(-d|--data(-raw|-binary|-urlencode)?|-F|--form|--json)$/;

/** Whether the command sends data or uses another method than GET. */
function writes(tokens: readonly string[]): boolean {
  return tokens.some((token, index) => {
    const method = token === "-X" || token === "--request";
    return WRITE_FLAGS.test(token) || (method && (tokens[index + 1] ?? "").toUpperCase() !== "GET");
  });
}

function httpUrl(value: string | undefined): string | null {
  try {
    const parsed = new URL(value ?? "");
    return /^https?:$/.test(parsed.protocol) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function parseCurl(command: string): CurlResult {
  const tokens = [...command.matchAll(/'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+)/g)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );
  if (writes(tokens)) {
    return { ok: false, error: "notGet" };
  }
  const flagged = tokens.indexOf("--url");
  const candidate =
    flagged >= 0 ? tokens[flagged + 1] : tokens.find((token) => /^https?:\/\//i.test(token));
  const url = httpUrl(candidate);
  return url === null ? { ok: false, error: "noUrl" } : { ok: true, url };
}

/** A resource the page loaded, as listed by the Performance API. */
export interface ResourceEntry {
  name: string;
  initiatorType: string;
  startTime: number;
}

const NOT_DATA = /\.(js|mjs|css|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|map|mp4|webm)(\?|$)/i;

/** Data requests (fetch / XHR) of the page's own site, newest first, without duplicates. */
export function pickRequestCandidates(
  entries: readonly ResourceEntry[],
  origin: string,
  max = 30,
): string[] {
  const urls = [...entries]
    .filter((entry) => entry.initiatorType === "fetch" || entry.initiatorType === "xmlhttprequest")
    .filter((entry) => !NOT_DATA.test(entry.name))
    .filter((entry) => {
      try {
        return new URL(entry.name).origin === origin;
      } catch {
        return false;
      }
    })
    .sort((a, b) => b.startTime - a.startTime)
    .map((entry) => entry.name);
  return [...new Set(urls)].slice(0, max);
}

/** A list found in a JSON response, with guesses for the editor's field selects. */
export interface ListCandidate {
  path: string;
  count: number;
  fields: string[];
  idPath: string | null;
  startPath: string | null;
  endPath: string | null;
  labelPath: string | null;
}

/** Scalar fields of an element, nested ones as dotted paths (2 levels). */
function fieldsOf(item: unknown, prefix = "", depth = 0): string[] {
  if (item === null || typeof item !== "object" || Array.isArray(item)) {
    return [];
  }
  return Object.entries(item as Record<string, unknown>).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      return depth < 1 ? fieldsOf(value, path, depth + 1) : [];
    }
    return Array.isArray(value) ? [] : [path];
  });
}

const leaf = (path: string) => path.split(".").at(-1)?.toLowerCase() ?? "";

function guess(fields: string[], sample: unknown, names: RegExp, dated: boolean): string | null {
  const matching = fields.filter((field) => names.test(leaf(field)));
  const usable = dated
    ? matching.filter((field) => parseDate(getPath(sample, field)) !== null)
    : matching;
  return usable[0] ?? null;
}

/** Lists in the JSON (root first, 3 levels deep), with the fields of their first element. */
export function analyzeJson(json: unknown): ListCandidate[] {
  const found: ListCandidate[] = [];
  const visit = (value: unknown, path: string, depth: number) => {
    if (Array.isArray(value)) {
      const sample: unknown = value[0];
      const fields = fieldsOf(sample);
      const startPath = guess(
        fields,
        sample,
        /^(start|begin|from|date|starts?_?at|datetime|time)/,
        true,
      );
      const endPath = guess(fields, sample, /^(end|until|to|ends?_?at|finish)/, true);
      found.push({
        path,
        count: value.length,
        fields,
        idPath: guess(fields, sample, /^(id|uuid|key|slug|ref)$/, false),
        startPath,
        endPath: endPath === startPath ? null : endPath,
        labelPath: guess(fields, sample, /^(title|name|label|status|description)$/, false),
      });
      return;
    }
    if (value !== null && typeof value === "object" && depth < 3) {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        visit(child, path ? `${path}.${key}` : key, depth + 1);
      }
    }
  };
  visit(json, "", 0);
  return found;
}
