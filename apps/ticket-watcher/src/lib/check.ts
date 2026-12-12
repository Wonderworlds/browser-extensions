import { detectBlocked } from "./blocked";
import { decideItems, selectItems } from "./items";
import type { StrategyId, WatchSpec } from "./model";
import type { FetchLike } from "./notifiers/types";
import type { CheckResult } from "./protocol";
import { applyRolling } from "./requests";
import { result } from "./strategies/dom";
import { evaluatePageCondition } from "./strategies/page-condition";
import { resolveStrategy } from "./strategies/registry";
import type { Availability } from "./strategies/types";

export interface CheckRequest {
  source: "fetch" | "dom";
  url: string;
  strategy: StrategyId;
  spec: WatchSpec;
  settleMs: number;
}

/** What a check needs from the page it runs in, injectable in tests. */
export interface CheckEnv {
  document: Document;
  location: { href: string };
  fetch: FetchLike;
  parseHtml: (html: string) => Document;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

/** How often the live page is re-read while a single-page app renders. */
export const SETTLE_STEP_MS = 400;
/** Larger responses are not read (a slot list is a few kilobytes). */
export const MAX_RESPONSE_CHARS = 2_000_000;
const JSON_ACCEPT = "application/json, text/javascript, */*; q=0.01";

type RequestWatch = Extract<WatchSpec, { source: "request" }>;

/** The same site as the page: requests never go elsewhere with the user's cookies. */
export function sameOrigin(url: string, pageUrl: string): boolean {
  try {
    return new URL(url).origin === new URL(pageUrl).origin;
  } catch {
    return false;
  }
}

/** Sends a same-site GET from the page, like the page's own scripts do. */
export function fetchFromPage(env: CheckEnv, url: string, json: boolean): Promise<Response> {
  if (!sameOrigin(url, env.location.href)) {
    throw new Error("crossOrigin");
  }
  return env.fetch(url, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    redirect: "follow",
    ...(json ? { headers: { accept: JSON_ACCEPT, "x-requested-with": "XMLHttpRequest" } } : {}),
  });
}

const unknown = (reason: Parameters<typeof result>[1], detail = ""): Availability =>
  result("unknown", reason, detail);

/** Watches a JSON request: elements are extracted and filtered here, judged by the background. */
async function checkRequest(spec: RequestWatch, env: CheckEnv): Promise<CheckResult> {
  const now = env.now();
  const response = await fetchFromPage(
    env,
    applyRolling(spec.request.url, spec.request.rolling, now),
    true,
  );
  const body = await response.text();
  const base = { status: response.status, items: null };
  const looksHtml = /^\s*</.test(body);
  if (looksHtml || response.status >= 400) {
    const doc = env.parseHtml(looksHtml ? body : "");
    const blocked = detectBlocked(doc, response.status, response.url || null);
    if (blocked) {
      return { ...base, availability: unknown("noSignal"), blocked };
    }
  }
  if (body.length > MAX_RESPONSE_CHARS) {
    return { ...base, availability: unknown("notJson", "too large"), blocked: null };
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { ...base, availability: unknown("notJson"), blocked: null };
  }
  const selection = selectItems(json, spec.request, spec.condition, spec.filters, now);
  if (!selection) {
    return { ...base, availability: unknown("listMissing", spec.request.listPath), blocked: null };
  }
  // Provisional decision (nothing seen yet): the background applies the seen elements.
  const decision = decideItems(selection, spec.condition, []);
  return {
    status: response.status,
    blocked: null,
    items: selection,
    availability: result(decision.state, decision.reason, String(decision.count)),
  };
}

/**
 * Runs in the watched tab. "fetch" downloads the page with the tab's own cookies and reads
 * the copy without disturbing what the user sees; "dom" reads the live page, waiting up to
 * `settleMs` for it to show a usable signal. Request watchers always fetch their request.
 */
export async function runCheck(request: CheckRequest, env: CheckEnv): Promise<CheckResult> {
  const { spec } = request;
  if (spec.source === "request") {
    return checkRequest(spec, env);
  }
  const strategy = resolveStrategy(request.strategy, request.url);
  const detect = (doc: Document) =>
    spec.source === "page" ? evaluatePageCondition(doc, spec.condition) : strategy.detect(doc);

  if (request.source === "fetch") {
    const response = await fetchFromPage(env, request.url, false);
    const doc = env.parseHtml(await response.text());
    const blocked = detectBlocked(doc, response.status, response.url || null);
    return {
      availability: blocked ? unknown("noSignal") : detect(doc),
      blocked,
      status: response.status,
      items: null,
    };
  }

  const deadline = env.now() + request.settleMs;
  for (;;) {
    const blocked = detectBlocked(env.document, null, env.location.href);
    if (blocked) {
      return { availability: unknown("noSignal"), blocked, status: null, items: null };
    }
    const availability = detect(env.document);
    if (availability.state !== "unknown" || env.now() >= deadline) {
      return { availability, blocked: null, status: null, items: null };
    }
    await env.sleep(SETTLE_STEP_MS);
  }
}

/** Response of a request, for the expert editor's preview. */
export interface Preview {
  status: number;
  contentType: string;
  body: string;
  truncated: boolean;
}

export const MAX_PREVIEW_CHARS = 300_000;

export async function previewRequest(
  url: string,
  rolling: Parameters<typeof applyRolling>[1],
  env: CheckEnv,
): Promise<Preview> {
  const response = await fetchFromPage(env, applyRolling(url, rolling, env.now()), true);
  const body = await response.text();
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    body: body.slice(0, MAX_PREVIEW_CHARS),
    truncated: body.length > MAX_PREVIEW_CHARS,
  };
}
