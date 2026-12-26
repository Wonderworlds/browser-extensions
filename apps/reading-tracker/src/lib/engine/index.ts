import { browser } from "wxt/browser";
import { getLanguage, setLanguage } from "../i18n";
import type { Library, Site } from "../model";
import { settings } from "../storage";
import { registerHandlers } from "./handlers";
import { log } from "./log";
import { resumeLast } from "./nav";
import { originPattern } from "./origins";
import { createMenu, onIconClicked, onMenuClicked } from "./panel";
import { syncIconBehavior } from "./platform";
import { flushPosition, forgetPending, readCurrent } from "./reading";
import { syncSites } from "./sites";
import { type Changes, setCommitListener, transact } from "./store";
import { pushView } from "./view";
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

async function applyChanges({ library, tabs }: Changes): Promise<void> {
  const views = tabs.map(async ({ tabId, before, after }) => {
    const same =
      before.panelOpen === after?.panelOpen && (before.toast === null) === (after.toast === null);
    if (after && !same) {
      await pushView(tabId, after);
    }
  });
  await Promise.all(views);
  if (library && library.before.sites !== library.after.sites) {
    await syncSites();
    await refreshTabs(changedSites(library));
  }
}

async function onInstalled(): Promise<void> {
  await createMenu();
  await syncSites();
  // The content scripts of the previous version cannot reach this one.
  const { sites } = await transact((transaction) => transaction.library());
  await refreshTabs(sites);
}

async function onTabGone(tabId: number): Promise<void> {
  await flushPosition(tabId);
  forgetPending(tabId);
  await onTabRemoved(tabId);
}

/** Also covers a site already followed, whose permission is given back. */
async function onPermissionAdded(patterns: readonly string[]): Promise<void> {
  await syncSites();
  const { sites } = await transact((transaction) => transaction.library());
  await refreshTabs(
    sites.filter((site) => site.origins.some((origin) => patterns.includes(originPattern(origin)))),
  );
}

async function onPermissionRemoved(): Promise<void> {
  await forgetRefusedSites();
  await syncSites();
}

/** Must stay synchronous: a stopped background only receives the events registered at start. */
export function startBackground(): void {
  registerHandlers();
  setCommitListener((changes) => launch(applyChanges(changes)));
  setChapterListener((tabId, url) => launch(readCurrent(tabId, url)));

  browser.runtime.onInstalled.addListener(() => launch(onInstalled()));
  browser.runtime.onStartup.addListener(() => {
    launch(createMenu()); // Its texts, and the title of the icon, are not kept by every browser.
    launch(transact((transaction) => transaction.tabs())); // Clears the states of the last session.
    launch(syncSites());
  });
  browser.permissions.onAdded.addListener(({ origins = [] }) => launch(onPermissionAdded(origins)));
  browser.permissions.onRemoved.addListener(() => launch(onPermissionRemoved()));

  browser.tabs.onRemoved.addListener((tabId) => launch(onTabGone(tabId)));
  browser.tabs.onUpdated.addListener((tabId, { status }) => {
    if (status === "complete") {
      launch(onPageLoaded(tabId));
    }
  });

  browser.action.onClicked.addListener((tab) => launch(onIconClicked(tab)));
  browser.contextMenus.onClicked.addListener((info, tab) => launch(onMenuClicked(info, tab)));
  browser.commands.onCommand.addListener((command, tab) => {
    if (command === "resume") {
      launch(resumeLast(tab?.id));
    }
  });

  settings.watch(({ docked, language }) => {
    launch(syncIconBehavior(docked));
    if (language !== getLanguage()) {
      launch(createMenu());
    }
  });
  launch(
    settings.getValue().then(({ docked, language }) => {
      setLanguage(language);
      return syncIconBehavior(docked);
    }),
  );
}
