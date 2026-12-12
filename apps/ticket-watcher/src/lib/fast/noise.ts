import type { Block, Snapshot } from "./snapshot";

/** What changes by itself on this page: ignored once the calibration reloads are done. */
export interface Noise {
  /** Block texts (numbers ignored) that came and went. */
  shapes: string[];
  /** Positions in the page whose text changed (carousel, ads, "people viewing"). */
  slots: string[];
}

export const CALIBRATION_RELOADS = 3;
export const NO_NOISE: Noise = { shapes: [], slots: [] };
const MAX_NOISE = 2_000;

const keyed = (blocks: readonly Block[]) => new Map(blocks.map((block) => [block.slot, block]));

/** Adds what differs between the baseline and a calibration snapshot to the noise. */
export function learnNoise(baseline: Snapshot, sample: Snapshot, noise: Noise): Noise {
  const before = new Set(baseline.blocks.map((block) => block.shape));
  const after = new Set(sample.blocks.map((block) => block.shape));
  const shapes = [
    ...[...before].filter((shape) => !after.has(shape)),
    ...[...after].filter((shape) => !before.has(shape)),
  ];
  const old = keyed(baseline.blocks);
  const slots = sample.blocks
    .filter((block) => {
      const previous = old.get(block.slot);
      return previous !== undefined && previous.text !== block.text;
    })
    .map((block) => block.slot);
  return {
    shapes: [...new Set([...noise.shapes, ...shapes])].slice(0, MAX_NOISE),
    slots: [...new Set([...noise.slots, ...slots])].slice(0, MAX_NOISE),
  };
}

export function isNoise(block: Block, noise: Noise): boolean {
  return noise.shapes.includes(block.shape) || noise.slots.includes(block.slot);
}
