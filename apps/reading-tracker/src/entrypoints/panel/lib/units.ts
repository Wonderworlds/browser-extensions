import { byLastRead } from "@/components/work-search";
import { progressLine, progressPercent, reachPercent, resumeLabel } from "@/components/work-text";
import { plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { type Group, groupOf, isUpToDate, preferredSource } from "@/lib/progress";

/** What a row displays. Only primitive values, so that unchanged rows are not rendered again. */
export interface RowView {
  id: string;
  title: string;
  sub: string;
  cover: string | null;
  favorite: boolean;
  /** null: the length of the work is unknown. */
  percent: number | null;
  /** Furthest progress, ahead of `percent` while the work is read again. */
  reach: number | null;
  /** Label of the play button; null when no address is known. */
  resume: string | null;
}

/** A line of the library: one work, or a saga that contains several. */
export interface Unit {
  key: string;
  group: Group;
  lastReadAt: number;
  row: RowView;
  /** Works of the saga by volume, empty for a single work. */
  volumes: RowView[];
}

const siteLine = (work: Work, siteNames: ReadonlyMap<string, string>): string | null => {
  const ids = new Set(work.sources.map((source) => source.siteId));
  if (ids.size > 1) {
    return t("panelSites", [String(ids.size)]);
  }
  return siteNames.get(preferredSource(work)?.siteId ?? "") ?? null;
};

export function rowOf(work: Work, siteNames: ReadonlyMap<string, string>): RowView {
  return {
    id: work.id,
    title: work.title,
    sub: [progressLine(work), siteLine(work, siteNames)].filter(Boolean).join(" · "),
    cover: work.cover,
    favorite: work.favorite,
    percent: progressPercent(work),
    reach: reachPercent(work),
    resume: resumeLabel(work),
  };
}

export const siteNamesOf = (library: Library): Map<string, string> =>
  new Map(library.sites.map((site) => [site.id, site.name]));

const isFinished = (work: Work) => work.state === "done" || isUpToDate(work);

function sagaUnit(
  saga: { id: string; title: string },
  works: readonly Work[],
  siteNames: ReadonlyMap<string, string>,
): Unit | null {
  const volumes = works.toSorted(
    (a, b) => (a.saga?.volume ?? Infinity) - (b.saga?.volume ?? Infinity) || byLastRead(b, a),
  );
  // The saga stands where its next volume to read is.
  const next = volumes.find((work) => !isFinished(work)) ?? volumes.at(-1);
  if (!next) {
    return null;
  }
  const finished = volumes.filter(isFinished).length;
  const group = groupOf(next);
  const count = [String(volumes.length), String(finished)];
  const volume = next.saga?.volume ?? null;
  return {
    key: `saga ${saga.id}`,
    group: group === "todo" && finished > 0 ? "reading" : group,
    lastReadAt: Math.max(...volumes.map((work) => work.lastReadAt ?? 0)),
    row: {
      ...rowOf(next, siteNames),
      title: saga.title,
      favorite: false, // Its volumes are, one by one.
      sub: [
        plural(finished, t("panelSagaCountOne", count), t("panelSagaCountOther", count)),
        volume === null ? null : t("panelVolume", [String(volume)]),
      ]
        .filter(Boolean)
        .join(" · "),
      percent: Math.round((finished / volumes.length) * 100),
      reach: null,
    },
    volumes: volumes.map((work) => {
      const row = rowOf(work, siteNames);
      const number = work.saga?.volume ?? null;
      return number === null ? row : { ...row, title: `${number}. ${row.title}` };
    }),
  };
}

/** All lines, last read first. A saga with a single known work is displayed as a work. */
export function buildUnits(library: Library): Unit[] {
  const siteNames = siteNamesOf(library);
  const sagas = new Map(library.sagas.map((saga) => [saga.id, saga]));
  const works = Object.values(library.works).toSorted(byLastRead);
  const bySaga = Map.groupBy(works, (work) => work.saga?.id ?? null);
  const seen = new Set<string>();
  const units: Unit[] = [];
  for (const work of works) {
    const saga = sagas.get(work.saga?.id ?? "");
    const siblings = saga ? (bySaga.get(saga.id) ?? []) : [];
    if (saga && siblings.length > 1) {
      const unit = seen.has(saga.id) ? null : sagaUnit(saga, siblings, siteNames);
      seen.add(saga.id);
      if (unit) {
        units.push(unit);
      }
      continue;
    }
    units.push({
      key: work.id,
      group: groupOf(work),
      lastReadAt: work.lastReadAt ?? 0,
      row: rowOf(work, siteNames),
      volumes: [],
    });
  }
  return units;
}

/** Work of the "Last read" card. */
export function lastReadWork(library: Library): Work | null {
  const [last] = Object.values(library.works)
    .filter((work) => work.lastReadAt !== null && groupOf(work) !== "done")
    .toSorted(byLastRead);
  return last ?? null;
}
