import type { Library, Site } from "../model";
import { toWorkNumber } from "../progress";
import type { TabState, Toast } from "../tab-state";
import { findTracked, keyOf, type Tracked } from "./facts";
import { CARRIED, isStillValid, SITE_TOASTS } from "./questions";

/** Works named by a toast. */
export function worksOf(toast: Toast): string[] {
  if (toast.kind === "severalWorks") {
    return toast.workIds;
  }
  return "workId" in toast ? [toast.workId] : [];
}

/** The displayed toast, unless what it says is no longer true. */
function keepToast(tab: TabState, library: Library, found: Tracked | null): Toast | null {
  const { toast, siteId } = tab;
  if (!toast || worksOf(toast).some((id) => !library.works[id])) {
    return null;
  }
  // About a site, or a message about something already done.
  if (SITE_TOASTS.includes(toast.kind) || CARRIED.includes(toast.kind)) {
    return toast;
  }
  const site = library.sites.find((item) => item.id === siteId);
  if (toast.kind === "noZone" && site?.measure === "chapter") {
    return null; // "Count by chapter" was chosen.
  }
  return site && isStillValid(toast, tab, found?.work ?? null, false) ? toast : null;
}

function findWork(tab: TabState, library: Library, site: Site | null): Tracked | null {
  const key = tab.analysis && keyOf(tab.analysis);
  return site && key ? findTracked(library, site.id, key) : null;
}

/** Work and chapter displayed. A missing chapter keeps the work whose link led to it. */
function placeOf(tab: TabState, library: Library, found: Tracked | null) {
  const { analysis, workId } = tab;
  if (analysis?.missing && workId && library.works[workId]) {
    return { workId, chapter: null };
  }
  if (!found) {
    return { workId: null, chapter: null };
  }
  const chapter = analysis?.kind === "chapter" ? analysis.chapter : null;
  return {
    workId: found.work.id,
    chapter: chapter === null ? null : toWorkNumber(found.source, chapter),
  };
}

/** Aligns the state of a tab with a library changed elsewhere (panel, other tab, undo). */
export function reconcileTab(tab: TabState, library: Library): TabState {
  const site = library.sites.find((item) => item.id === tab.siteId && item.enabled) ?? null;
  const found = findWork(tab, library, site);
  const next = { ...tab, siteId: site?.id ?? null, ...placeOf(tab, library, found) };
  next.toast = keepToast(next, library, found);
  const same = (["siteId", "workId", "chapter", "toast"] as const).every(
    (name) => next[name] === tab[name],
  );
  return same ? tab : next;
}
