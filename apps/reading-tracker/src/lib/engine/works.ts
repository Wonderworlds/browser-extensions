import { type Command, undoOf } from "../commands";
import { maxRead } from "../progress";
import type { TabState, Toast } from "../tab-state";
import { typeOfSite } from "../work-types";
import { findTracked, followCommands, keyOf, linkCommands } from "./facts";
import { isCutDifferently, offerToken, type Separated, unknownWork } from "./questions";
import { settle } from "./reading";
import { worksOf } from "./reconcile";
import { type Scope, type Transaction, transact } from "./store";
import { contextOf, endToast } from "./visits";

/** Changes of the library asked by the panel, the toast and the options page. */

/** Commands that record reading: they may finish the work. */
const READING: readonly Command["type"][] = ["readChapters", "setReadThrough"];

/** `tabId`: tab whose page displays the sender, null when it is not in a page. */
export function runCommand(
  scope: Scope,
  command: Command,
  tabId: number | null,
): Promise<{ undo: string | null }> {
  return transact(scope, async (transaction) => {
    const { before, after } = await transaction.run([command]);
    if (before === after) {
      return { undo: null };
    }
    const undo = await transaction.saveUndo(undoOf(before, after));
    // The window may have changed its list since: the message would name a work of another one.
    const shown =
      tabId !== null && (await transaction.listOf(tabId)) === (await transaction.listId());
    if (shown && "id" in command && READING.includes(command.type)) {
      const toast = await endToast(transaction, command.id, before, after);
      if (toast) {
        const tab = await transaction.tab(tabId);
        await transaction.setTab(tabId, { ...tab, toast });
      }
    }
    return { undo };
  });
}

export function undoCommand(id: string, tabId: number | null): Promise<boolean> {
  return transact(tabId, async (transaction) => {
    if (!(await transaction.undo(id))) {
      return false;
    }
    const tab = tabId === null ? null : await transaction.tab(tabId);
    if (tab?.toast?.kind === "autoLinked" && tab.toast.undo === id) {
      // Otherwise the next page would link them again.
      await transaction.separate(pairsOf(tab, [tab.toast.workId]));
    }
    const key = tab?.analysis && keyOf(tab.analysis);
    if (
      tabId !== null &&
      tab?.siteId &&
      key &&
      tab.toast?.kind === "added" &&
      tab.toast.undo === id
    ) {
      // The user just changed their mind: not offered again at once.
      await transaction.dismiss(tabId, offerToken(tab.siteId, key));
    }
    return true;
  });
}

interface UnknownPage {
  tab: TabState;
  analysis: NonNullable<TabState["analysis"]>;
  siteId: string;
  key: string;
}

/** The page of the tab, which must be about a work, on a followed site. */
async function pageOf(transaction: Transaction, tabId: number): Promise<UnknownPage> {
  const tab = await transaction.tab(tabId);
  const { analysis } = tab;
  const { site } = await contextOf(transaction, tabId, analysis?.origin);
  const key = analysis && keyOf(analysis);
  if (!analysis || !site || !key) {
    throw new Error("No work can be followed in this tab");
  }
  return { tab, analysis, siteId: site.id, key };
}

const pairsOf = (
  { siteId, analysis }: Pick<TabState, "siteId" | "analysis">,
  workIds: readonly string[],
): Separated[] => {
  const key = analysis && keyOf(analysis);
  return siteId && key ? workIds.map((workId) => ({ workId, siteId, key })) : [];
};

/** Shows a message about the work which the page now belongs to. */
async function showLinked(
  transaction: Transaction,
  tabId: number,
  { tab, siteId, key }: UnknownPage,
  toast: Toast,
): Promise<void> {
  const found = findTracked(await transaction.library(), siteId, key);
  const chapter = tab.analysis?.kind === "chapter" ? tab.analysis.chapter : null;
  const next: TabState = {
    ...tab,
    workId: found?.work.id ?? null,
    chapter: found && chapter !== null ? Math.max(0, chapter - found.source.offset) : null,
    seen: null,
  };
  await settle(transaction, tabId, next);
  // The question that remains, if any, is asked when this message is closed.
  await transaction.setTab(tabId, { ...next, toast });
}

export interface FollowRequest {
  title: string;
  cover: string | null;
  chapter: number | null;
  total: number | null;
  previousRead: boolean;
  tags?: string[] | undefined;
  /** Not given: the one of the site. */
  typeId?: string | null | undefined;
  /** Another version of this work, with its own progress. */
  versionOf?: string | undefined;
}

export function followWork(tabId: number, given: FollowRequest): Promise<{ workId: string }> {
  return transact(tabId, async (transaction) => {
    const page = await pageOf(transaction, tabId);
    const { siteId, key, tab } = page;
    const library = await transaction.library();
    const known = findTracked(library, siteId, key);
    if (known) {
      await showLinked(transaction, tabId, page, {
        kind: "added",
        workId: known.work.id,
        undo: null,
      });
      return { workId: known.work.id };
    }
    const id = crypto.randomUUID();
    const { typeId = typeOfSite(library, siteId) } = given;
    const commands = followCommands(
      page.analysis,
      { ...given, id, siteId, key, typeId },
      tab,
      transaction.now,
    );
    const { before, after } = await transaction.run(commands);
    const undo = await transaction.saveUndo(undoOf(before, after));
    const analysis =
      given.chapter === null
        ? page.analysis
        : { ...page.analysis, kind: "chapter" as const, chapter: given.chapter };
    await showLinked(
      transaction,
      tabId,
      { ...page, tab: { ...tab, analysis, givenChapter: given.chapter } },
      { kind: "added", workId: id, undo },
    );
    return { workId: id };
  });
}

export function linkWork(tabId: number, workId: string, sameAs?: number): Promise<void> {
  return transact(tabId, async (transaction) => {
    const page = await pageOf(transaction, tabId);
    const { tab, analysis, siteId, key } = page;
    const library = await transaction.library();
    const work = library.works[workId];
    if (!work) {
      throw new Error("Unknown work");
    }
    if (sameAs === undefined && isCutDifferently(work, analysis)) {
      await transaction.setTab(tabId, { ...tab, toast: { kind: "numbering", workId } });
      return;
    }
    const offset = sameAs === undefined ? 0 : sameAs - maxRead(work);
    const owner = findTracked(library, siteId, key)?.work;
    const unlink: Command[] =
      owner && owner.id !== workId ? [{ type: "unlinkSource", id: owner.id, siteId, key }] : [];
    const { before, after } = await transaction.run([
      ...unlink,
      ...linkCommands(workId, analysis, siteId, key, offset),
    ]);
    const undo = await transaction.saveUndo(undoOf(before, after));
    await showLinked(transaction, tabId, page, { kind: "linked", workId, undo });
  });
}

export function ignoreWork(tabId: number): Promise<void> {
  return transact(tabId, async (transaction) => {
    const { tab, analysis, siteId, key } = await pageOf(transaction, tabId);
    const title = analysis.title ?? "";
    const { externalIds } = analysis;
    const { before, after } = await transaction.run([
      { type: "ignore", id: crypto.randomUUID(), title, siteId, key, externalIds },
    ]);
    const undo = await transaction.saveUndo(undoOf(before, after));
    await transaction.setTab(tabId, { ...tab, toast: { kind: "ignored", title, undo } });
  });
}

/** Undoes an automatic link completely, or only removes the site from the work. */
async function unlink(transaction: Transaction, toast: Toast | null, command: Command) {
  const undoId = toast?.kind === "autoLinked" ? toast.undo : null;
  if (!undoId || !(await transaction.undo(undoId))) {
    await transaction.run([command]);
  }
}

export function separateWork(tabId: number): Promise<void> {
  return transact(tabId, async (transaction) => {
    const { tab, analysis, siteId, key } = await pageOf(transaction, tabId);
    const linked = findTracked(await transaction.library(), siteId, key)?.work.id;
    const workIds = new Set([
      ...(tab.toast ? worksOf(tab.toast) : []),
      ...(linked ? [linked] : []),
    ]);
    await transaction.separate(pairsOf(tab, [...workIds]));
    if (linked) {
      await unlink(transaction, tab.toast, { type: "unlinkSource", id: linked, siteId, key });
    }
    await transaction.setTab(tabId, {
      ...tab,
      workId: null,
      chapter: null,
      toast: unknownWork(analysis),
    });
  });
}
