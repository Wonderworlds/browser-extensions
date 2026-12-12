import type { REASON_KINDS } from "../model";
import { ACTION_TEXT, SOLD_OUT_TEXT } from "../strategies/markers";
import type { PageDiff } from "./diff";

/** How relevant a change is: strong signals alert at every sensitivity, weak ones only at High. */

import type { Sensitivity } from "../model";

export const THRESHOLDS: Record<Sensitivity, number> = { high: 10, medium: 50, low: 100 };

export const STRONG = 100;
export const MEDIUM = 50;
export const WEAK = 10;
const WEAK_CAP = 40;
const BIG_CHANGE_RATIO = 0.15;
const BIG_CHANGE_BONUS = 20;
const MIN_TEXT = 20;

/** Sold-out wording, plus "no slot" phrasings of booking calendars. */
const NOTHING_TEXT = new RegExp(
  `${SOLD_OUT_TEXT.source}|aucun (créneau|creneau)|pas de (créneau|creneau|place)|no (slots?|availability)`,
  "i",
);
const AVAILABLE_TEXT = /\b(disponibles?|available|en vente|on sale|places? restantes?|left)\b/i;
const COUNT_CONTEXT =
  /(places?|billets?|tickets?|seats?|sièges?|créneaux|créneau|creneaux?|slots?|disponib|available|restant|left)/i;

export type ReasonKind = (typeof REASON_KINDS)[number];
export interface Reason {
  kind: ReasonKind;
  text: string;
  points: number;
}

export interface Relevance {
  score: number;
  /** Strongest first, at most 3. */
  reasons: Reason[];
  /** Block to highlight in the page. */
  highlight: string | null;
}

function actionReasons(diff: PageDiff): Reason[] {
  const actions = [...diff.enabled, ...diff.added].filter(
    (block) => block.clickable && ACTION_TEXT.test(block.text),
  );
  return actions.map((block) => ({ kind: "action", text: block.text, points: STRONG }));
}

function soldOutReasons(diff: PageDiff): Reason[] {
  const gone = diff.removed.filter((block) => NOTHING_TEXT.test(block.text));
  const stillThere = diff.added.some((block) => NOTHING_TEXT.test(block.text));
  return stillThere
    ? []
    : gone.map((block) => ({ kind: "soldOutGone", text: block.text, points: STRONG }));
}

function countReasons(diff: PageDiff): Reason[] {
  return diff.counts
    .filter(
      ({ block, from, to }) =>
        to > from && COUNT_CONTEXT.test(block.text) && !NOTHING_TEXT.test(block.text),
    )
    .map(({ block }) => ({ kind: "count", text: block.text, points: MEDIUM }));
}

function textReasons(diff: PageDiff): Reason[] {
  const available = diff.added
    .filter((block) => AVAILABLE_TEXT.test(block.text) && !NOTHING_TEXT.test(block.text))
    .map((block): Reason => ({ kind: "available", text: block.text, points: MEDIUM }));
  const plain = [
    ...diff.added
      .filter((block) => block.text.length >= MIN_TEXT && !AVAILABLE_TEXT.test(block.text))
      .map((block): Reason => ({ kind: "added", text: block.text, points: WEAK })),
    ...diff.removed
      .filter((block) => block.text.length >= MIN_TEXT && !NOTHING_TEXT.test(block.text))
      .map((block): Reason => ({ kind: "removed", text: block.text, points: WEAK })),
  ];
  return [...available, ...plain];
}

/** Scores a diff; the highlight is the block of the strongest reason still on the page. */
export function scoreChange(diff: PageDiff): Relevance {
  const reasons = [
    ...actionReasons(diff),
    ...soldOutReasons(diff),
    ...countReasons(diff),
    ...textReasons(diff),
  ].sort((a, b) => b.points - a.points);
  const strongish = reasons
    .filter((reason) => reason.points > WEAK)
    .reduce((sum, r) => sum + r.points, 0);
  const weak = Math.min(
    WEAK_CAP,
    reasons.filter((reason) => reason.points === WEAK).reduce((sum, r) => sum + r.points, 0),
  );
  const big = diff.totalChars > 0 && diff.changedChars / diff.totalChars > BIG_CHANGE_RATIO;
  const onPage = [...diff.added, ...diff.enabled, ...diff.counts.map((count) => count.block)];
  const top = reasons.find((reason) => reason.kind !== "removed" && reason.kind !== "soldOutGone");
  return {
    score: strongish + weak + (big ? BIG_CHANGE_BONUS : 0),
    reasons: reasons.slice(0, 3),
    highlight: onPage.find((block) => block.text === top?.text)?.slot ?? null,
  };
}

export const isRelevant = (relevance: Relevance, sensitivity: Sensitivity) =>
  relevance.score >= THRESHOLDS[sensitivity];
