import {
  type CheckMode,
  EASY_PAGE_KINDS,
  type EditorMode,
  type Filters,
  type ItemConditionKind,
  NO_FILTERS,
  type PageConditionKind,
  type RollingParam,
  type StrategyId,
  type Watcher,
  type WatcherPatch,
  type WatchSource,
  type WatchSpec,
  watcherPatchSchema,
  watchSpecSchema,
} from "./model";

/** Page condition fields as typed in the form; every kind keeps its values while switching. */
export interface PageDraft {
  kind: PageConditionKind;
  text: string;
  regex: boolean;
  count: "number" | "occurrences";
  min: string;
  selector: string;
}

export interface RequestDraft {
  url: string;
  rolling: RollingParam[];
  listPath: string;
  idPath: string | null;
  startPath: string | null;
  endPath: string | null;
  labelPath: string | null;
  condition: ItemConditionKind;
  min: string;
  fieldPath: string;
  fieldValue: string;
  filters: Filters;
}

/** A watcher's settings as edited in the options form (raw input values). */
export interface WatcherDraft {
  title: string;
  strategy: StrategyId;
  mode: CheckMode;
  interval: string;
  editorMode: EditorMode;
  source: WatchSource;
  page: PageDraft;
  request: RequestDraft;
}

/** What the easy editor shows: the site's detection or one of the easy page conditions. */
export type EasyChoice = "site" | (typeof EASY_PAGE_KINDS)[number];

const EMPTY_PAGE: PageDraft = {
  kind: "text-appears",
  text: "",
  regex: false,
  count: "number",
  min: "1",
  selector: "",
};

const EMPTY_REQUEST: RequestDraft = {
  url: "",
  rolling: [],
  listPath: "",
  idPath: null,
  startPath: null,
  endPath: null,
  labelPath: null,
  condition: "new-items",
  min: "1",
  fieldPath: "",
  fieldValue: "",
  filters: NO_FILTERS,
};

function pageDraft(spec: WatchSpec): PageDraft {
  if (spec.source !== "page") {
    return EMPTY_PAGE;
  }
  const { condition } = spec;
  switch (condition.kind) {
    case "text-appears":
    case "text-disappears":
      return { ...EMPTY_PAGE, kind: condition.kind, text: condition.text, regex: condition.regex };
    case "count-at-least":
      return {
        ...EMPTY_PAGE,
        kind: condition.kind,
        text: condition.text,
        count: condition.count,
        min: String(condition.min),
      };
    default:
      return { ...EMPTY_PAGE, kind: condition.kind, selector: condition.selector };
  }
}

function requestDraft(spec: WatchSpec): RequestDraft {
  if (spec.source !== "request") {
    return EMPTY_REQUEST;
  }
  const { condition } = spec;
  return {
    ...spec.request,
    condition: condition.kind,
    min: condition.kind === "count-at-least" ? String(condition.min) : "1",
    fieldPath: condition.kind === "field-equals" ? condition.path : "",
    fieldValue: condition.kind === "field-equals" ? condition.value : "",
    filters: spec.filters,
  };
}

export function toDraft(watcher: Watcher): WatcherDraft {
  return {
    title: watcher.title,
    strategy: watcher.strategy,
    mode: watcher.mode,
    interval: String(watcher.intervalSec),
    editorMode: watcher.editorMode,
    source: watcher.spec.source,
    page: pageDraft(watcher.spec),
    request: requestDraft(watcher.spec),
  };
}

/** The easy choice matching the draft; null when only the expert editor can show it. */
export function easyChoice(draft: WatcherDraft): EasyChoice | null {
  if (draft.source === "site") {
    return "site";
  }
  if (draft.source === "page") {
    return EASY_PAGE_KINDS.find((kind) => kind === draft.page.kind) ?? null;
  }
  return null;
}

/** Applies an easy choice: easy text conditions are plain text, never regular expressions. */
export function chooseEasy(draft: WatcherDraft, choice: EasyChoice): WatcherDraft {
  return choice === "site"
    ? { ...draft, source: "site" }
    : { ...draft, source: "page", page: { ...draft.page, kind: choice, regex: false } };
}

function pageCondition(page: PageDraft): unknown {
  switch (page.kind) {
    case "text-appears":
    case "text-disappears":
      return { kind: page.kind, text: page.text, regex: page.regex };
    case "count-at-least":
      return { kind: page.kind, text: page.text, count: page.count, min: Number(page.min) };
    default:
      return { kind: page.kind, selector: page.selector };
  }
}

function itemCondition(request: RequestDraft): unknown {
  switch (request.condition) {
    case "count-at-least":
      return { kind: request.condition, min: Number(request.min) };
    case "field-equals":
      return { kind: request.condition, path: request.fieldPath, value: request.fieldValue };
    default:
      return { kind: request.condition };
  }
}

/** The spec the draft describes, or null when a value is invalid. */
export function draftToSpec(draft: WatcherDraft): WatchSpec | null {
  const { request } = draft;
  const raw =
    draft.source === "site"
      ? { source: "site" }
      : draft.source === "page"
        ? { source: "page", condition: pageCondition(draft.page) }
        : {
            source: "request",
            request: {
              url: request.url.trim(),
              rolling: request.rolling,
              listPath: request.listPath,
              idPath: request.idPath,
              startPath: request.startPath,
              endPath: request.endPath,
              labelPath: request.labelPath,
            },
            condition: itemCondition(request),
            filters: request.filters,
          };
  const parsed = watchSpecSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Turns the draft into a validated patch, or null when a value is invalid. */
export function draftToPatch(draft: WatcherDraft): WatcherPatch | null {
  const spec = draftToSpec(draft);
  if (!spec) {
    return null;
  }
  const parsed = watcherPatchSchema.safeParse({
    title: draft.title.trim(),
    strategy: draft.strategy,
    mode: draft.mode,
    intervalSec: Number(draft.interval),
    spec,
    editorMode: draft.editorMode,
  });
  return parsed.success ? parsed.data : null;
}
