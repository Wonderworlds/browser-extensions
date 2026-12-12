import type { Filters, ItemCondition, ReasonCode, RequestSpec } from "./model";

/**
 * Elements read from a JSON response (slots, offers…): pure functions shared by the content
 * script (extraction, filters) and the background (seen elements, alert text).
 */

/** What is kept of one element: enough to recognize it, filter it and describe it. */
export interface CompactItem {
  id: string;
  start: string | null;
  end: string | null;
  label: string | null;
}

/** Elements left after filters (capped) and how many there were in all. */
export interface Selection {
  list: CompactItem[];
  total: number;
}

export const MAX_ITEMS = 100;

/** Value at a dotted path ("data.slots", "offers.0.price"); "" is the value itself. */
export function getPath(value: unknown, path: string): unknown {
  if (path === "") {
    return value;
  }
  let current: unknown = value;
  for (const key of path.split(".")) {
    if (current === null || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** JSON with sorted keys: the same element always gives the same text. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Short FNV-1a hash, to identify elements that have no id field. */
export function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return (value >>> 0).toString(36);
}

const scalar = (value: unknown): string | null =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : null;

/** Milliseconds since epoch for an ISO string or a timestamp (seconds or ms); null otherwise. */
export function parseDate(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e11 ? value * 1000 : value;
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function compact(item: unknown, request: RequestSpec): CompactItem {
  const id = request.idPath === null ? null : scalar(getPath(item, request.idPath));
  const asIso = (path: string | null) => {
    const time = path === null ? null : parseDate(getPath(item, path));
    return time === null ? null : new Date(time).toISOString();
  };
  const label = request.labelPath === null ? null : scalar(getPath(item, request.labelPath));
  return {
    id: (id ?? hash(stableStringify(item))).slice(0, 200),
    start: asIso(request.startPath),
    end: asIso(request.endPath),
    label: label === null ? null : label.slice(0, 120),
  };
}

const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const localTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

/** Whether an element passes the date filters (local time). Elements without a date are kept. */
export function passesFilters(item: CompactItem, filters: Filters, now: number): boolean {
  if (item.start === null) {
    return true;
  }
  const start = new Date(item.start);
  if (filters.weekdays.length > 0 && !filters.weekdays.includes(start.getDay())) {
    return false;
  }
  const time = localTime(start);
  if (filters.timeFrom !== null && time < filters.timeFrom) {
    return false;
  }
  if (filters.timeTo !== null && time > filters.timeTo) {
    return false;
  }
  const day = localDay(start);
  if (filters.excluded.some((range) => day >= range.from && day <= range.to)) {
    return false;
  }
  return start.getTime() >= now + filters.minLeadMinutes * 60_000;
}

const same = (a: unknown, b: string) => scalar(a)?.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Finds the list in the JSON, keeps the elements that pass the filters (and the field test
 * of a "field equals" condition). null when there is no list at `listPath`.
 */
export function selectItems(
  json: unknown,
  request: RequestSpec,
  condition: ItemCondition,
  filters: Filters,
  now: number,
): Selection | null {
  const list = getPath(json, request.listPath);
  if (!Array.isArray(list)) {
    return null;
  }
  const kept = list
    .filter(
      (item) =>
        condition.kind !== "field-equals" || same(getPath(item, condition.path), condition.value),
    )
    .map((item) => compact(item, request))
    .filter((item) => passesFilters(item, filters, now));
  return { list: kept.slice(0, MAX_ITEMS), total: kept.length };
}

export interface Decision {
  state: "available" | "unavailable";
  reason: ReasonCode;
  /** Elements the alert is about (new ones for "new elements", else all kept ones). */
  items: CompactItem[];
  count: number;
}

/** Applies the condition to the selected elements; `seenIds` are the ones already reported. */
export function decideItems(
  selection: Selection,
  condition: ItemCondition,
  seenIds: readonly string[],
): Decision {
  const { list, total } = selection;
  switch (condition.kind) {
    case "new-items": {
      const seen = new Set(seenIds);
      const fresh = list.filter((item) => !seen.has(item.id));
      if (fresh.length > 0) {
        return { state: "available", reason: "newItems", items: fresh, count: fresh.length };
      }
      return {
        state: "unavailable",
        reason: total > 0 ? "noNewItems" : "noItems",
        items: [],
        count: total,
      };
    }
    case "count-at-least":
      return total >= condition.min
        ? { state: "available", reason: "countReached", items: list, count: total }
        : { state: "unavailable", reason: "countBelow", items: [], count: total };
    case "field-equals":
      return total > 0
        ? { state: "available", reason: "fieldMatched", items: list, count: total }
        : { state: "unavailable", reason: "fieldNotMatched", items: [], count: 0 };
    default:
      return total > 0
        ? { state: "available", reason: "itemsFound", items: list, count: total }
        : { state: "unavailable", reason: "noItems", items: [], count: 0 };
  }
}

/** Ids to remember after an alert: the newest first, capped. */
export function rememberIds(seenIds: readonly string[], items: readonly CompactItem[], max = 1000) {
  const next = [...items.map((item) => item.id), ...seenIds];
  return [...new Set(next)].slice(0, max);
}

/** "sam. 13 déc., 11:00–12:00, …" (dates) or the labels; "+N" when there are more. */
export function describeItems(items: readonly CompactItem[], locale: string, max = 4): string {
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  const hour = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
  const parts = items.slice(0, max).map((item) => {
    if (item.start === null) {
      return item.label ?? item.id;
    }
    const start = new Date(item.start);
    const end = item.end === null ? "" : `–${hour.format(new Date(item.end))}`;
    return `${day.format(start)} ${hour.format(start)}${end}`;
  });
  const more = items.length > max ? ` +${items.length - max}` : "";
  return `${parts.join(", ")}${more}`;
}
