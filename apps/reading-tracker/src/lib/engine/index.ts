import { browser } from "wxt/browser";
import { getLanguage, setLanguage } from "../i18n";
import type { Library, Site } from "../model";
import { settings } from "../storage";
import { markNewPage } from "./badge";
import { registerHandlers } from "./handlers";
import { onTabAttached, onTabDetached, onWindowRemoved } from "./lists";
import { log } from "./log";
import { resumeLast } from "./nav";
import { originPattern } from "./origins";
import { createMenu, onIconClicked, onMenuClicked } from "./panel";
import { ownIconClicks } from "./platform";
import { flushPosition, forgetPending, readCurrent } from "./reading";
import { syncSites } from "./sites";
import { type Changes, setCommitListener, transact } from "./store";
import { isSameView, pushView } from "./view";
import {
  forgetRefusedSites,
  onPageLoaded,
  onTabRemoved,
  refreshTabs,
  setChapterListener,
} from "./visits";

/** Runs a task started by an event: nobody waits for its result. */
function launch(task: Promise<unknown>): void {
  task.catch((error: unknown) => log.error("failed", error));
}

/** Sites whose pages must be read again: new, enabled, moved, or read differently. */
export function changedSites({ before, after }: { before: Library; after: Library }): Site[] {
  const aspect = (site: Site | undefined) =>
    site && JSON.stringify([site.enabled, site.origins, site.measure, site.selectors]);
  const old = new Map(before.sites.map((site) => [site.id, aspect(site)]));
  return after.sites.filter((site) => site.enabled && old.get(site.id) !== aspect(site));
}

async function applyChanges({ libraries, tabs }: Changes): Promise<void> {
  const views = tabs.map(async ({ tabId, before, after }) => {
    if (after && !isSameView(before, after)) {
      await pushView(tabId, after);
    }
  });
  await Promise.all(views);
  const changed = libraries.filter(({ before, after }) => before.sites !== after.sites);
  if (changed.length > 0) {
    await syncSites();
    await Promise.all(changed.map((library) => refreshTabs(library.listId, changedSites(library))));
  }
}

/** Reads again the pages of the sites of every list, each in the windows that show it. */
async function refreshSites(isConcerned: (site: Site) => boolean): Promise<void> {
  const lists = await transact(null, async (transaction) =>
    Promise.all(
      (await transaction.lists()).map(async ({ id }) => ({
        id,
        sites: (await transaction.library(id)).sites.filter(isConcerned),
      })),
    ),
  );
  await Promise.all(lists.map(({ id, sites }) => refreshTabs(id, sites)));
}

async function onInstalled(): Promise<void> {
  await createMenu();
  await syncSites();
  // The content scripts of the previous version cannot reach this one.
  await refreshSites(() => true);
}

async function onTabGone(tabId: number): Promise<void> {
  await flushPosition(tabId);
  forgetPending(tabId);
  await onTabRemoved(tabId);
}

/** Also covers a site already followed, whose permission is given back. */
async function onPermissionAdded(patterns: readonly string[]): Promise<void> {
  await syncSites();
  await refreshSites((site) =>
    site.origins.some((origin) => patterns.includes(originPattern(origin))),
  );
}

async function onPermissionRemoved(): Promise<void> {
  await forgetRefusedSites();
  await syncSites();
}

/** Must stay synchronous: a stopped background only receives the events registered at start. */
export function startBackground(): void {
  registerHandlers();
  launch(ownIconClicks());
  setCommitListener((changes) => launch(applyChanges(changes)));
  setChapterListener((tabId, url) => launch(readCurrent(tabId, url)));

  browser.runtime.onInstalled.addListener(() => launch(onInstalled()));
  browser.runtime.onStartup.addListener(() => {
    launch(createMenu()); // Its texts, and the title of the icon, are not kept by every browser.
    launch(transact(null, (transaction) => transaction.tabs())); // Clears the states of the last session.
    launch(syncSites());
  });
  browser.permissions.onAdded.addListener(({ origins = [] }) => launch(onPermissionAdded(origins)));
  browser.permissions.onRemoved.addListener(() => launch(onPermissionRemoved()));

  browser.tabs.onRemoved.addListener((tabId) => launch(onTabGone(tabId)));
  browser.tabs.onUpdated.addListener((tabId, { status }) => {
    if (status === "loading" || status === "complete") {
      launch(markNewPage(tabId));
    }
    if (status === "complete") {
      launch(onPageLoaded(tabId));
    }
  });
  browser.tabs.onDetached.addListener((tabId, { oldWindowId }) =>
    onTabDetached(tabId, oldWindowId),
  );
  browser.tabs.onAttached.addListener((tabId) => launch(onTabAttached(tabId)));
  browser.windows.onRemoved.addListener((windowId) => launch(onWindowRemoved(windowId)));

  browser.action.onClicked.addListener((tab) => launch(onIconClicked(tab)));
  browser.contextMenus.onClicked.addListener((info, tab) => launch(onMenuClicked(info, tab)));
  browser.commands.onCommand.addListener((command, tab) => {
    if (command === "resume") {
      launch(resumeLast(tab?.id));
    }
  });

  settings.watch(({ language }) => {
    if (language !== getLanguage()) {
      launch(createMenu());
    }
  });
  launch(settings.getValue().then(({ language }) => setLanguage(language)));
}
