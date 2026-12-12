import type { TabMode } from "@/lib/model";

/** Number of real delays kept per watcher. */
export const MAX_SAMPLES = 20;
/** Below this many samples the measure says nothing. */
export const MIN_SAMPLES = 3;
/** Median delay above interval × this ratio: the watcher is slowed down. */
export const SLOW_RATIO = 1.5;

/** Appends a measured delay, keeping the last MAX_SAMPLES. */
export function pushSample(samples: readonly number[], ms: number): number[] {
  return [...samples, Math.max(0, Math.round(ms))].slice(-MAX_SAMPLES);
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  const lower = sorted[middle - 1] ?? upper;
  return sorted.length % 2 === 0 ? (lower + upper) / 2 : upper;
}

export interface Pace {
  /** Median real delay between checks, null until there are enough samples. */
  observedMs: number | null;
  /** observed / target. */
  ratio: number | null;
  slow: boolean;
}

/** Compares the real pace of a watcher with the interval it was asked for. */
export function measurePace(samples: readonly number[], targetMs: number): Pace {
  if (samples.length < MIN_SAMPLES || targetMs <= 0) {
    return { observedMs: null, ratio: null, slow: false };
  }
  const observedMs = median(samples) ?? 0;
  const ratio = observedMs / targetMs;
  return { observedMs, ratio, slow: ratio >= SLOW_RATIO };
}

export interface TabPlacement {
  active: boolean;
  windowTabCount: number;
  windowState: string | undefined;
}

/**
 * How Chrome sees the watched tab. Hidden tabs (inactive, or in a minimized window) are
 * throttled; the active tab of its own window is not, even behind other windows.
 */
export function classifyTab({ active, windowTabCount, windowState }: TabPlacement): TabMode {
  if (windowState === "minimized") {
    return "minimized";
  }
  if (!active) {
    return "background";
  }
  return windowTabCount === 1 ? "dedicated" : "shared";
}

/** Whether the UI should offer to move the tab into a window of its own. */
export function shouldSuggestDedicatedWindow(mode: TabMode, pace: Pace): boolean {
  return mode === "background" || mode === "minimized" || (mode === "shared" && pace.slow);
}
