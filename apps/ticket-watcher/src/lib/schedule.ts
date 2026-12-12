/** Timing rules of the watchers: all pure, all in milliseconds. */

/** Spread of each delay around the configured interval (±20 %), so checks are not robotic. */
export const JITTER = 0.2;
/** Longest delay after repeated errors. */
export const MAX_ERROR_BACKOFF_MS = 5 * 60_000;
/** Longest delay between passive retries on a blocking page. */
export const MAX_BLOCK_BACKOFF_MS = 2 * 60_000;
/** While waiting for the user to clear a blocking page, the live tab is only observed. */
export const OBSERVE_INTERVAL_MS = 5_000;

/** `intervalMs` spread by ±JITTER; `random` is in [0, 1). */
export function withJitter(intervalMs: number, random: number = Math.random()): number {
  return Math.round(intervalMs * (1 - JITTER + 2 * JITTER * random));
}

/** Exponential backoff after `errors` consecutive failures (429, network...). */
export function errorBackoffMs(intervalMs: number, errors: number): number {
  if (errors <= 0) {
    return intervalMs;
  }
  return Math.min(intervalMs * 2 ** Math.min(errors, 10), MAX_ERROR_BACKOFF_MS);
}

/** Delay before the next passive retry on a blocking page (attempt 1, 2, ...). */
export function blockRetryDelayMs(intervalMs: number, attempts: number): number {
  return Math.min(intervalMs * 2 ** Math.max(attempts, 0), MAX_BLOCK_BACKOFF_MS);
}

/** When the next check is due after a check started at `now`. */
export function nextCheckAt(
  now: number,
  intervalMs: number,
  errors: number,
  random: number = Math.random(),
): number {
  return now + withJitter(errorBackoffMs(intervalMs, errors), random);
}
