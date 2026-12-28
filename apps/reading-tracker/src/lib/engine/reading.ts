import type { Command } from "../commands";
import { isToRead, toWorkNumber } from "../progress";
import { messaging } from "../protocol";
import type { TabState } from "../tab-state";
import {
  continueFrom,
  decideProgress,
  decideRead,
  type PageProgress,
  skippedChapters,
} from "./counting";
import { findTracked, keyOf } from "./facts";
import { openIn } from "./nav";
import { chapterToken, isQuestion, pageQuestion } from "./questions";
import { type Transaction, transact } from "./store";
import { toContent } from "./view";
import { contextOf, endToast, watchChapter } from "./visits";

/** Reading: position in the chapter, chapters read, answers to the questions about them. */

const SAVE_EVERY = 5_000;

/** Only timings and the last few seconds of scrolling: nothing that matters if it is lost. */
interface Pending {
  savedAt: number;
  command: Command | null;
  /** List of the command: the tab may be closed, or show another one, when it is written. */
  listId: string | null;
  timer: ReturnType<typeof setTimeout> | null;
}
const pending = new Map<number, Pending>();

function takePending(tabId: number, now: number): Pick<Pending, "command" | "listId"> {
  const entry = pending.get(tabId);
  if (entry?.timer) {
    clearTimeout(entry.timer);
  }
  pending.set(tabId, { savedAt: now, command: null, listId: null, timer: null });
  return { command: entry?.command ?? null, listId: entry?.listId ?? null };
}

export async function flushPosition(tabId: number): Promise<void> {
  const { command, listId } = takePending(tabId, Date.now());
  if (command?.type !== "setPosition" || listId === null) {
    return;
  }
  await transact({ listId }, async (transaction) => {
    const { works } = await transaction.library();
    const work = works[command.id];
    // Finished meanwhile: the position is no longer useful.
    const { chapter } = command.position;
    if (work && isToRead(work, chapter)) {
      await transaction.run([command]);
    }
  });
}

/** Before the works or the lists of the windows change. */
export async function flushPositions(): Promise<void> {
  await Promise.all([...pending.keys()].map(flushPosition));
}

/** The position to write now; otherwise it is written within a few seconds. */
function throttle(tabId: number, listId: string, command: Command, now: number): Command | null {
  const entry = pending.get(tabId) ?? { savedAt: 0, command: null, listId: null, timer: null };
  const wait = entry.savedAt + SAVE_EVERY - now;
  if (wait <= 0) {
    takePending(tabId, now);
    return command;
  }
  entry.command = command;
  entry.listId = listId;
  entry.timer ??= setTimeout(() => void flushPosition(tabId), wait);
  pending.set(tabId, entry);
  return null;
}

export function forgetPending(tabId: number): void {
  takePending(tabId, 0);
  pending.delete(tabId);
}

async function record(
  transaction: Transaction,
  tabId: number,
  tab: TabState,
  command: Command,
): Promise<void> {
  const { before, after } = await transaction.run([command]);
  // Nothing is offered over a question: it would not be displayed, and not offered again.
  const workId = isQuestion(tab.toast) ? null : tab.workId;
  const ended = workId === null ? null : await endToast(transaction, workId, before, after);
  await transaction.setTab(tabId, ended ? { ...tab, toast: ended } : tab);
}

export function onProgress(tabId: number, progress: PageProgress): Promise<void> {
  return transact(tabId, async (transaction) => {
    const state = await transaction.tab(tabId);
    const context = await contextOf(transaction, tabId, state.analysis?.origin);
    const decision = decideProgress(context, progress);
    if (!decision) {
      return;
    }
    const { tab, position, read } = decision;
    if (read) {
      takePending(tabId, 0);
      await record(transaction, tabId, tab, read);
      return;
    }
    await transaction.setTab(tabId, tab);
    const command =
      position && throttle(tabId, await transaction.listId(), position, transaction.now);
    if (command) {
      await transaction.run([command]);
    }
  });
}

/** The chapter of the page is finished: "next" button, or long enough on a chapter-only site. */
export function readCurrent(tabId: number, url: string): Promise<void> {
  return transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    const command = decideRead(await contextOf(transaction, tabId, tab.analysis?.origin), url);
    if (command) {
      takePending(tabId, 0);
      await record(transaction, tabId, tab, command);
    }
  });
}

/** Displays what remains to be asked, and starts counting when nothing does. */
export async function settle(
  transaction: Transaction,
  tabId: number,
  tab: TabState,
): Promise<void> {
  const context = {
    ...(await contextOf(transaction, tabId, tab.analysis?.origin)),
    tab,
  };
  await transaction.setTab(tabId, { ...tab, toast: pageQuestion(context) });
  watchChapter(tabId, tab, context.site);
}

export async function answerJump(tabId: number, choice: "update" | "goto" | "peek"): Promise<void> {
  const target = await transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    const work = tab.workId ? (await transaction.library()).works[tab.workId] : undefined;
    if (!work || tab.chapter === null) {
      return null;
    }
    if (choice === "peek") {
      await transaction.setTab(tabId, { ...tab, toast: null, peek: true });
      return null;
    }
    if (choice === "goto") {
      return {
        workId: work.id,
        chapter: skippedChapters(work, tab.chapter)[0],
        siteId: tab.siteId ?? undefined,
      };
    }
    await transaction.run(continueFrom(work, tab.chapter));
    await settle(transaction, tabId, { ...tab, toast: null });
    return null;
  });
  if (target) {
    const opened = await openIn(tabId, { ...target, newTab: false });
    // Address unknown: the last chapter read leads to it.
    if (!opened) {
      await openIn(tabId, { workId: target.workId, siteId: target.siteId, newTab: false });
    }
  }
}

export function setPeek(tabId: number, peek: boolean): Promise<void> {
  return transact(tabId, async (transaction) => {
    const tab = { ...(await transaction.tab(tabId)), peek };
    const asking = tab.toast?.kind === "jump" || tab.toast?.kind === "unknownChapter";
    if (tab.toast === null || (peek && asking)) {
      await settle(transaction, tabId, tab);
    } else {
      await transaction.setTab(tabId, tab);
    }
  });
}

/** Chapter given by the user, in the site's numbers. */
export function setChapter(tabId: number, chapter: number): Promise<void> {
  return transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    const { analysis } = tab;
    const key = analysis && keyOf(analysis);
    const found =
      tab.siteId && key ? findTracked(await transaction.library(), tab.siteId, key) : null;
    if (!analysis || !found) {
      return;
    }
    await transaction.dismiss(tabId, chapterToken(analysis.url));
    await settle(transaction, tabId, {
      ...tab,
      analysis: { ...analysis, kind: "chapter", chapter },
      givenChapter: chapter,
      chapter: toWorkNumber(found.source, chapter),
      peek: false,
    });
  });
}

export async function scrollToStart(tabId: number): Promise<void> {
  await toContent(tabId, (target) =>
    messaging.sendMessage("content.scrollTo", { page: 0, ratio: 0 }, target),
  );
  await transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    if (tab.toast?.kind === "resumed") {
      await settle(transaction, tabId, tab);
    }
  });
}
