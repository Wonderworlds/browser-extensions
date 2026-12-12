import { isNoise, type Noise } from "./noise";
import { type Block, numbersOf, type Snapshot } from "./snapshot";

/** How the page differs from the baseline, noise left out. */
export interface PageDiff {
  added: Block[];
  removed: Block[];
  /** Same block, now clickable. */
  enabled: Block[];
  /** Same block, a number changed. */
  counts: { block: Block; from: number; to: number }[];
  /** Characters in added and removed blocks, and in the whole current page. */
  changedChars: number;
  totalChars: number;
}

/** Blocks indexed by shape, with an occurrence number for repeated ones. */
function byShape(blocks: readonly Block[]): Map<string, Block> {
  const seen = new Map<string, number>();
  const index = new Map<string, Block>();
  for (const block of blocks) {
    const count = seen.get(block.shape) ?? 0;
    seen.set(block.shape, count + 1);
    index.set(`${block.shape}\u0000${count}`, block);
  }
  return index;
}

function firstChange(before: Block, after: Block): { from: number; to: number } | null {
  const from = numbersOf(before.text);
  const to = numbersOf(after.text);
  for (let index = 0; index < Math.max(from.length, to.length); index++) {
    if (from[index] !== to[index]) {
      return { from: from[index] ?? 0, to: to[index] ?? 0 };
    }
  }
  return null;
}

export function diffSnapshots(baseline: Snapshot, current: Snapshot, noise: Noise): PageDiff {
  const old = byShape(baseline.blocks.filter((block) => !isNoise(block, noise)));
  const now = byShape(current.blocks.filter((block) => !isNoise(block, noise)));
  const diff: PageDiff = {
    added: [],
    removed: [],
    enabled: [],
    counts: [],
    changedChars: 0,
    totalChars: current.chars,
  };
  for (const [key, block] of now) {
    const before = old.get(key);
    if (!before) {
      diff.added.push(block);
      continue;
    }
    if (block.clickable && !before.clickable) {
      diff.enabled.push(block);
    }
    const change = firstChange(before, block);
    if (change) {
      diff.counts.push({ block, ...change });
    }
  }
  for (const [key, block] of old) {
    if (!now.has(key)) {
      diff.removed.push(block);
    }
  }
  diff.changedChars = [...diff.added, ...diff.removed].reduce(
    (sum, block) => sum + block.text.length,
    0,
  );
  return diff;
}
