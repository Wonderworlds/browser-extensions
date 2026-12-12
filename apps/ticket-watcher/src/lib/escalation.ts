import type { BlockReason, BlockState } from "@/lib/model";

/** Passive attempts before asking the user: one wait, then two slower retries. */
export const PASSIVE_ATTEMPTS = 3;
/** How long one passive attempt waits for a challenge to clear by itself. */
export const PASSIVE_WAIT_MS = 20_000;

/**
 * What to do when a check meets a blocking page. Nothing here interacts with the page:
 * - "passive-wait": reload once and wait, many challenges validate themselves in a real browser;
 * - "notify": passive attempts are exhausted, ask the user to clear it (once);
 * - "observe": the user has been asked, watch the live tab until the page is back.
 */
export type BlockAction = "passive-wait" | "notify" | "observe";

export function onBlocked(
  previous: BlockState | null,
  reason: BlockReason,
  now: number,
): { block: BlockState; action: BlockAction } {
  if (!previous) {
    // A waiting room keeps the user's place: never reload it, ask the user right away.
    if (reason === "queue") {
      return {
        block: { reason, since: now, attempts: PASSIVE_ATTEMPTS, notified: true },
        action: "notify",
      };
    }
    return { block: { reason, since: now, attempts: 1, notified: false }, action: "passive-wait" };
  }
  if (previous.attempts < PASSIVE_ATTEMPTS) {
    return {
      block: { ...previous, reason, attempts: previous.attempts + 1 },
      action: "passive-wait",
    };
  }
  if (!previous.notified) {
    return { block: { ...previous, reason, notified: true }, action: "notify" };
  }
  return { block: { ...previous, reason }, action: "observe" };
}
