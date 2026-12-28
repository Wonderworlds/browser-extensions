import { useEffect, useMemo, useRef, useState } from "react";
import type { Tag } from "@/lib/model";
import { matchTags, type SiteTag } from "@/lib/tag-match";

export interface SiteTagChoice {
  found: SiteTag[];
  /** Values kept: the user's own tags at first; a new one must be chosen. */
  picked: ReadonlySet<string>;
  toggle: (value: string) => void;
  /** Keeps every tag, or none of them. */
  setAll: (all: boolean) => void;
}

const NONE: ReadonlyMap<string, boolean> = new Map();

/** Tags of a site offered to the user. `labels` must be stable. */
export function useTagChoice(labels: readonly string[], tags: readonly Tag[]): SiteTagChoice {
  const found = useMemo(() => matchTags(labels, tags), [labels, tags]);
  const [answers, setAnswers] = useState(NONE);
  const picked = useMemo(
    () => new Set(found.filter((t) => answers.get(t.value) ?? t.known).map((t) => t.value)),
    [found, answers],
  );
  const toggle = (value: string) => setAnswers(new Map(answers).set(value, !picked.has(value)));
  const setAll = (all: boolean) => setAnswers(new Map(found.map((tag) => [tag.value, all])));
  return { found, picked, toggle, setAll };
}

const NO_LABELS: readonly string[] = [];

/** Same, for the work of a page: `load` asks for its tags each time `page` changes. */
export function useSiteTags(
  page: string | null,
  load: () => Promise<string[] | null>,
  tags: readonly Tag[],
): SiteTagChoice & { loading: boolean; labels: string[] } {
  const [answer, setAnswer] = useState<{ page: string; labels: string[] } | null>(null);
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    if (page === null) {
      return;
    }
    let stale = false;
    latest
      .current()
      .catch(() => null) // Never prevents from adding the work.
      .then((labels) => {
        if (!stale) {
          setAnswer({ page, labels: labels ?? [] });
        }
      });
    return () => {
      stale = true;
    };
  }, [page]);
  const current = answer?.page === page ? answer : null;
  const choice = useTagChoice(current?.labels ?? NO_LABELS, tags);
  const labels = choice.found.filter((tag) => choice.picked.has(tag.value)).map((tag) => tag.label);
  return { ...choice, loading: page !== null && current === null, labels };
}
