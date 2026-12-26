/** Test builds of the extension in .output: Chrome with the local sites allowed, Firefox zipped. */
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const wxt = (args: string[], env: Record<string, string>) =>
  Bun.spawn(["bunx", "wxt", "build", ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdout: "ignore",
    stderr: "inherit",
  }).exited;

// One after the other: both builds generate the same types in .wxt.
const failed =
  (await wxt([], { E2E: "1", OUT_DIR: ".output/e2e" })) ||
  (await wxt(["-b", "firefox"], { OUT_DIR: ".output/e2e" }));
if (failed) {
  process.exit(1);
}
const folder = join(ROOT, ".output/e2e/firefox-mv3");
await mkdir(join(ROOT, ".output/e2e"), { recursive: true });
const entries: Record<string, Uint8Array> = {};
for (const file of await readdir(folder, { recursive: true, withFileTypes: true })) {
  if (file.isFile()) {
    const path = join(file.parentPath, file.name);
    // Firefox takes the language of the system: the journeys read French texts.
    const source = path.replace("_locales/en/", "_locales/fr/");
    entries[path.slice(folder.length + 1)] = await Bun.file(source).bytes();
  }
}
await Bun.write(join(ROOT, ".output/e2e/firefox.zip"), await zip(entries));

/** Minimal zip without compression: enough for a temporary add-on, no dependency. */
function zip(files: Record<string, Uint8Array>): Uint8Array {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const header = (signature: number, fields: [size: 2 | 4, value: number][], name: Uint8Array) => {
    const out = new Uint8Array(4 + fields.reduce((sum, [size]) => sum + size, 0) + name.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, signature, true);
    let at = 4;
    for (const [size, value] of fields) {
      if (size === 2) {
        view.setUint16(at, value, true);
      } else {
        view.setUint32(at, value, true);
      }
      at += size;
    }
    out.set(name, at);
    return out;
  };
  for (const [path, data] of Object.entries(files)) {
    const name = new TextEncoder().encode(path);
    const common: [2 | 4, number][] = [
      [2, 20],
      [2, 0x0800],
      [2, 0],
      [2, 0],
      [2, 0x21],
      [4, Bun.hash.crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
    ];
    const local = header(0x04034b50, common, name);
    directory.push(
      header(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name),
    );
    parts.push(local, data);
    offset += local.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = header(
    0x06054b50,
    [
      [2, 0],
      [2, 0],
      [2, directory.length],
      [2, directory.length],
      [4, size],
      [4, offset],
      [2, 0],
    ],
    new Uint8Array(),
  );
  return Buffer.concat([...parts, ...directory, end]);
}
