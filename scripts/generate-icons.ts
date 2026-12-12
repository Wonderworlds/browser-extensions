/**
 * Generates placeholder extension icons (rounded square with a ring) as PNGs, without any
 * image library. Replace them with real artwork before publishing.
 *
 *   bun scripts/generate-icons.ts <public-icon-dir> [#hex-color]
 */
import { join } from "node:path";
import { deflateSync } from "node:zlib";

export const ICON_SIZES = [16, 32, 48, 96, 128] as const;

type Rgb = readonly [number, number, number];

export function parseHexColor(hex: string): Rgb {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) {
    throw new Error(`Invalid color "${hex}", expected #rrggbb`);
  }
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Deterministic, pleasant color derived from a name (used for new extensions). */
export function colorFromName(name: string): string {
  const hue = Number(Bun.hash(name) % 360n);
  const s = 0.55;
  const l = 0.45;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const channel = (n: number) =>
    Math.round(f(n) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, Bun.hash.crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** RGBA of one pixel: rounded square of `rgb` with a white ring in the middle. */
function pixel(
  x: number,
  y: number,
  size: number,
  [r, g, b]: Rgb,
): [number, number, number, number] {
  const radius = size * 0.22;
  const center = (size - 1) / 2;
  const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
  const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
  const alpha = Math.hypot(dx, dy) <= radius ? 255 : 0;
  const d = Math.hypot(x - center, y - center);
  const ring = d <= size * 0.3 && d >= size * 0.18;
  return ring ? [255, 255, 255, alpha] : [r, g, b, alpha];
}

/** Renders one RGBA icon and encodes it as PNG. */
export function renderIcon(size: number, rgb: Rgb): Uint8Array {
  const stride = size * 4 + 1; // +1: per-row filter byte (0 = none)
  const rows = new Uint8Array(size * stride);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      rows.set(pixel(x, y, size, rgb), y * stride + 1 + x * 4);
    }
  }

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [
    signature,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })), // PNG needs the zlib wrapper
    chunk("IEND", new Uint8Array()),
  ];
  return new Uint8Array(Buffer.concat(parts));
}

export async function writeIcons(dir: string, color: string): Promise<void> {
  const rgb = parseHexColor(color);
  await Promise.all(
    ICON_SIZES.map((size) => Bun.write(join(dir, `${size}.png`), renderIcon(size, rgb))),
  );
}

if (import.meta.main) {
  const [dir, color = "#3b82f6"] = process.argv.slice(2);
  if (!dir) {
    console.error("Usage: bun scripts/generate-icons.ts <public-icon-dir> [#hex-color]");
    process.exit(1);
  }
  await writeIcons(dir, color);
  console.log(`Icons written to ${dir}`);
}
