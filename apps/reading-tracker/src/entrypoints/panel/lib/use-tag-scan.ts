import { useEffect, useRef, useState } from "react";
import type { ReviewItem } from "./import-review";

/** Between two pages: the site must not feel the import. */
const PAUSE_MS = 400;
/** The site refuses, or cannot be read: no need to insist. */
const MAX_FAILURES = 5;

export interface TagScan {
  /** Site's labels by reviewed work. */
  labels: ReadonlyMap<string, readonly string[]>;
  done: number;
  total: number;
  running: boolean;
}
const IDLE: TagScan = { labels: new Map(), done: 0, total: 0, running: false };

/**
 * Works whose tags are worth reading: those already tagged by the user are left alone, and only the
 * site of the tab can be read.
 */
export const worksToTag = (items: readonly ReviewItem[], origin: string | undefined) =>
  items.filter(
    ({ existing, scanned }) => !existing?.tags.length && new URL(scanned.url).origin === origin,
  );

type Read = (url: string) => Promise<string[] | null>;

/** Reads the page of each work, one after the other. */
async function* readAll(
  items: readonly ReviewItem[],
  read: Read,
  pause: number,
): AsyncGenerator<TagScan> {
  const total = items.length;
  const labels = new Map<string, readonly string[]>();
  let failures = 0;
  for (const [index, item] of items.entries()) {
    const found = await read(item.scanned.url).catch(() => null);
    failures = found === null ? failures + 1 : 0;
    if (found && found.length > 0) {
      labels.set(item.id, found);
    }
    const running = index + 1 < total && failures < MAX_FAILURES;
    yield { labels: new Map(labels), done: index + 1, total, running };
    if (!running) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

/** Reads the tags of the works until the end, `stop`, or the closing of the panel. */
export function useTagScan(read: Read, pause = PAUSE_MS) {
  const [scan, setScan] = useState(IDLE);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const start = async (items: readonly ReviewItem[]) => {
    run.current += 1;
    const own = run.current;
    setScan({ ...IDLE, total: items.length, running: items.length > 0 });
    for await (const progress of readAll(items, read, pause)) {
      if (run.current !== own) {
        return;
      }
      setScan(progress);
    }
  };
  /** Keeps what was already read. */
  const stop = () => {
    run.current += 1;
    setScan((last) => ({ ...last, running: false }));
  };
  return { scan, start, stop };
}
