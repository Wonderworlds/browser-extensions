import type { MessageSender } from "@repo/extension-kit/messaging";
import { browser } from "wxt/browser";
import { messaging } from "../protocol";
import { settings, tabStates } from "../storage";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { onSiteGranted, onSiteMoved, openPermissionWindow } from "./follow-site";
import { learnWork, siteTags } from "./learning";
import {
  chooseList,
  createList,
  currentList,
  moveToList,
  protectList,
  removeList,
  renameList,
} from "./lists";
import { activeTab, goBack, openIn, openOptions, stay } from "./nav";
import { originOf } from "./origins";
import { closePanel, dockPanel, showPanel } from "./panel";
import { cancelPick, onPicked, savePick, scanPage, startPick } from "./picking";
import { CARRIED } from "./questions";
import { answerJump, onProgress, readCurrent, scrollToStart, setChapter, setPeek } from "./reading";
import { showToast } from "./toasts";
import { pageView } from "./view";
import { noteAlive, refreshPage, seePage } from "./visits";
import { followWork, ignoreWork, linkWork, runCommand, separateWork, undoCommand } from "./works";

/** Who may send what. Pages of the extension are trusted, content scripts are not. */

const isExtensionPage = (sender: MessageSender): boolean =>
  sender.url?.startsWith(browser.runtime.getURL("/")) === true;

const refuse = (sender: MessageSender) => new Error(`Message refused from ${sender.url}`);

/** Accepts only the pages of the extension. */
const trusted =
  <I, O>(handler: (data: I, sender: MessageSender) => O) =>
  (data: I, sender: MessageSender): O => {
    if (!isExtensionPage(sender)) {
      throw refuse(sender);
    }
    return handler(data, sender);
  };

/** Same, about a tab: the one given, or the one that contains the sender. */
const aboutTab = <I extends { tabId?: number | undefined }, O>(
  handler: (tabId: number, data: I) => O,
) =>
  trusted((data: I, sender) => {
    const tabId = data.tabId ?? sender.tab?.id;
    if (tabId === undefined) {
      throw new Error("No tab given");
    }
    return handler(tabId, data);
  });

/** Accepts only the page displayed by a tab, about itself. */
const fromPage =
  <I, O>(urlOf: (data: I) => string | null, handler: (tabId: number, data: I) => O) =>
  (data: I, sender: MessageSender): O => {
    const tabId = sender.tab?.id;
    const url = urlOf(data);
    const own = url === null || originOf(url) === originOf(sender.url);
    if (
      tabId === undefined ||
      sender.frameId !== 0 ||
      isExtensionPage(sender) ||
      originOf(sender.url) === null ||
      !own
    ) {
      throw refuse(sender);
    }
    noteAlive(tabId);
    return handler(tabId, data);
  };

/** In the tab of a page; the pages of the extension opened in their own tab are not in a frame. */
const frameTab = (sender: MessageSender): number | null =>
  sender.frameId ? (sender.tab?.id ?? null) : null;

/** Tab that tells the window of the sender. The browser's side panel is in none: it was clicked. */
const placeOf = async (sender: MessageSender, tabId?: number): Promise<number | null> =>
  tabId ?? sender.tab?.id ?? (await activeTab());

/** Questions about the page left are not displayed while the new one is being read. */
const isStale = (tab: TabState, url: string | undefined) =>
  tab.url !== url && tab.toast !== null && !CARRIED.includes(tab.toast.kind);

async function viewOf(tabId: number, url: string | undefined) {
  const tab = (await tabStates.getValue())[String(tabId)] ?? EMPTY_TAB;
  const { docked } = await settings.getValue();
  return pageView(isStale(tab, url) ? { ...tab, toast: null } : tab, docked);
}

const nothing = async (work: Promise<unknown>): Promise<undefined> => {
  await work;
};

export function registerHandlers(): void {
  const { onMessage } = messaging;

  onMessage(
    "tab.id",
    trusted((_data, sender) => frameTab(sender)),
  );

  onMessage(
    "library.run",
    trusted(async ({ listId, ...command }, sender) =>
      runCommand(listId ? { listId } : await placeOf(sender), command, frameTab(sender)),
    ),
  );
  onMessage(
    "library.undo",
    trusted(({ undo }, sender) => undoCommand(undo, frameTab(sender))),
  );

  onMessage(
    "list.current",
    trusted(async ({ tabId }, sender) => currentList(await placeOf(sender, tabId))),
  );
  onMessage(
    "list.choose",
    trusted(async ({ tabId, listId, password }, sender) => {
      const place = await placeOf(sender, tabId);
      if (place === null) {
        throw new Error("No window given");
      }
      return chooseList(place, listId, password);
    }),
  );
  onMessage(
    "list.create",
    trusted(({ name, password }) => createList(name, password)),
  );
  onMessage(
    "list.protect",
    trusted(({ listId, ...change }) => protectList(listId, change)),
  );
  onMessage(
    "list.rename",
    trusted(({ listId, name }) => nothing(renameList(listId, name))),
  );
  onMessage(
    "list.remove",
    trusted(({ listId }) => nothing(removeList(listId))),
  );
  onMessage(
    "list.move",
    trusted(({ from, to, workIds, password }) => moveToList(from, to, workIds, password)),
  );

  onMessage(
    "nav.openWork",
    trusted(async ({ tabId, ...request }, sender) =>
      openIn(tabId ?? sender.tab?.id ?? (await activeTab()), request),
    ),
  );
  onMessage(
    "nav.back",
    aboutTab((tabId) => nothing(goBack(tabId))),
  );
  onMessage(
    "nav.stay",
    aboutTab((tabId) => nothing(stay(tabId))),
  );
  onMessage(
    "nav.options",
    trusted(async ({ section }, sender) => nothing(openOptions(section, await placeOf(sender)))),
  );

  onMessage(
    "panel.show",
    aboutTab((tabId, { workId }) => nothing(showPanel(tabId, workId))),
  );
  onMessage(
    "panel.close",
    aboutTab((tabId) => nothing(closePanel(tabId))),
  );
  onMessage(
    "panel.dock",
    aboutTab((tabId, { docked }) => nothing(dockPanel(tabId, docked))),
  );
  onMessage(
    "toast.show",
    aboutTab((tabId, { toast }) => nothing(showToast(tabId, toast))),
  );

  onMessage(
    "site.granted",
    trusted(async ({ tabId, origin, granted, siteId, typeId }, sender) =>
      nothing(
        onSiteGranted(await placeOf(sender, tabId), tabId ?? frameTab(sender), origin, granted, {
          siteId,
          typeId,
        }),
      ),
    ),
  );
  onMessage(
    "site.askPermission",
    trusted(({ tabId, origin, siteId, typeId }, sender) =>
      nothing(openPermissionWindow(tabId ?? frameTab(sender), origin, { siteId, typeId })),
    ),
  );
  onMessage(
    "site.moved",
    trusted(async ({ tabId, origin, siteId }, sender) =>
      nothing(onSiteMoved(await placeOf(sender, tabId), tabId ?? frameTab(sender), origin, siteId)),
    ),
  );

  onMessage(
    "work.follow",
    aboutTab(async (tabId, data) => {
      const followed = await followWork(tabId, data);
      void learnWork(tabId);
      return followed;
    }),
  );
  onMessage(
    "work.link",
    aboutTab(async (tabId, { workId, sameAs }) => {
      await linkWork(tabId, workId, sameAs);
      void learnWork(tabId);
      return null;
    }),
  );
  onMessage(
    "work.ignore",
    aboutTab((tabId) => nothing(ignoreWork(tabId))),
  );
  onMessage(
    "work.separate",
    aboutTab((tabId) => nothing(separateWork(tabId))),
  );

  onMessage(
    "reading.jump",
    aboutTab((tabId, { choice }) => nothing(answerJump(tabId, choice))),
  );
  onMessage(
    "reading.peek",
    aboutTab((tabId, { peek }) => nothing(setPeek(tabId, peek))),
  );
  onMessage(
    "reading.chapter",
    aboutTab((tabId, { chapter }) => nothing(setChapter(tabId, chapter))),
  );
  onMessage(
    "reading.fromStart",
    aboutTab((tabId) => nothing(scrollToStart(tabId))),
  );

  onMessage(
    "page.pick",
    aboutTab((tabId, { target }) => startPick(tabId, target)),
  );
  onMessage(
    "page.cancelPick",
    aboutTab((tabId) => nothing(cancelPick(tabId))),
  );
  onMessage(
    "page.savePick",
    aboutTab((tabId) => nothing(savePick(tabId))),
  );
  onMessage(
    "page.analyse",
    aboutTab((tabId) => refreshPage(tabId)),
  );
  onMessage(
    "page.tags",
    aboutTab((tabId, { url }) => siteTags(tabId, url)),
  );
  onMessage(
    "page.scan",
    aboutTab((tabId) => scanPage(tabId)),
  );

  onMessage(
    "page.seen",
    fromPage(
      ({ url, origin }) => (originOf(url) === origin ? url : ""),
      (tabId, analysis) => seePage(tabId, analysis),
    ),
  );
  onMessage(
    "page.progress",
    fromPage(
      ({ url }) => url,
      (tabId, progress) => nothing(onProgress(tabId, progress)),
    ),
  );
  onMessage(
    "page.next",
    fromPage(
      ({ url }) => url,
      (tabId, { url }) => nothing(readCurrent(tabId, url)),
    ),
  );
  onMessage(
    "page.picked",
    fromPage(
      () => null,
      (tabId, picked) => nothing(onPicked(tabId, picked)),
    ),
  );
  onMessage(
    "page.list",
    fromPage(
      () => null,
      (tabId: number) => currentList(tabId),
    ),
  );
  onMessage("page.view", (data, sender) =>
    fromPage(
      () => null,
      (tabId: number) => viewOf(tabId, sender.url),
    )(data, sender),
  );
}
