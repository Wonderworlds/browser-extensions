import { detectBlocked } from "./blocked";
import type { Rule, StrategyId } from "./model";
import type { FetchLike } from "./notifiers/types";
import type { CheckResult } from "./protocol";
import { result } from "./strategies/dom";
import { resolveStrategy } from "./strategies/registry";

export interface CheckRequest {
  source: "fetch" | "dom";
  url: string;
  strategy: StrategyId;
  rule: Rule | null;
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

/**
 * Runs in the watched tab. "fetch" downloads the page with the tab's own cookies and reads
 * the copy without disturbing what the user sees; "dom" reads the live page, waiting up to
 * `settleMs` for it to show a usable signal.
 */
export async function runCheck(request: CheckRequest, env: CheckEnv): Promise<CheckResult> {
  const strategy = resolveStrategy(request.strategy, request.url);

  if (request.source === "fetch") {
    const response = await env.fetch(request.url, {
      credentials: "include",
      cache: "no-store",
      redirect: "follow",
    });
    const doc = env.parseHtml(await response.text());
    const blocked = detectBlocked(doc, response.status, response.url || null);
    return {
      availability: blocked ? result("unknown", "noSignal") : strategy.detect(doc, request.rule),
      blocked,
      status: response.status,
    };
  }

  const deadline = env.now() + request.settleMs;
  for (;;) {
    const blocked = detectBlocked(env.document, null, env.location.href);
    if (blocked) {
      return { availability: result("unknown", "noSignal"), blocked, status: null };
    }
    const availability = strategy.detect(env.document, request.rule);
    if (availability.state !== "unknown" || env.now() >= deadline) {
      return { availability, blocked: null, status: null };
    }
    await env.sleep(SETTLE_STEP_MS);
  }
}
