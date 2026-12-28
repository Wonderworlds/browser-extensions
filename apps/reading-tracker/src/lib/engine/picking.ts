import { setLanguage, t } from "../i18n";
import type { ScannedList, Selectors } from "../model";
import { messaging } from "../protocol";
import { settings } from "../storage";
import type { Picked, PickTarget } from "../tab-state";
import { transact } from "./store";
import { ensureContent, toContent } from "./view";
import { refreshPage } from "./visits";

/** Elements targeted by the user in the page, and lists of works read from it. */

const HINTS: Record<PickTarget, () => string> = {
  title: () => t("bgPickTitle"),
  cover: () => t("bgPickCover"),
  chapter: () => t("bgPickChapter"),
  total: () => t("bgPickTotal"),
  zone: () => t("bgPickZone"),
};

export async function startPick(tabId: number, target: PickTarget): Promise<boolean> {
  const state = await transact(tabId, (transaction) => transaction.tab(tabId));
  if (!(await ensureContent(tabId, state))) {
    return false;
  }
  setLanguage((await settings.getValue()).language);
  const message = { target, hint: HINTS[target](), done: t("bgPickDone") };
  // Before the message: the user may be faster than the answer.
  await patch(tabId, { picking: target, picked: null });
  const answer = await toContent(tabId, (to) => messaging.sendMessage("content.pick", message, to));
  if (!answer) {
    await patch(tabId, { picking: null });
  }
  return answer !== null;
}

const patch = (tabId: number, values: { picking: PickTarget | null; picked?: null }) =>
  transact(tabId, async (transaction) =>
    transaction.setTab(tabId, { ...(await transaction.tab(tabId)), ...values }),
  );

export async function cancelPick(tabId: number): Promise<void> {
  await patch(tabId, { picking: null });
  await toContent(tabId, (to) => messaging.sendMessage("content.cancelPick", undefined, to));
}

/** Only an element that the user was asked for is accepted. */
export function onPicked(tabId: number, picked: Omit<Picked, "at"> | null): Promise<void> {
  return transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    if (tab.picking === null || (picked && picked.target !== tab.picking)) {
      return;
    }
    await transaction.setTab(tabId, {
      ...tab,
      picking: null,
      picked: picked ? { ...picked, at: transaction.now } : tab.picked,
    });
  });
}

const selectorsOf = ({ target, selector }: Picked): Selectors | null =>
  target === "title" || target === "chapter" || target === "zone" ? { [target]: selector } : null;

export async function savePick(tabId: number): Promise<void> {
  const saved = await transact(tabId, async (transaction) => {
    const { picked, siteId } = await transaction.tab(tabId);
    const selectors = picked && selectorsOf(picked);
    if (!selectors || !siteId) {
      return false;
    }
    await transaction.run([{ type: "editSite", id: siteId, patch: {}, selectors }]);
    return true;
  });
  if (saved) {
    await refreshPage(tabId);
  }
}

export async function scanPage(tabId: number): Promise<ScannedList[] | null> {
  const state = await transact(tabId, (transaction) => transaction.tab(tabId));
  if (!(await ensureContent(tabId, state))) {
    return null;
  }
  const answer = await toContent(tabId, (to) =>
    messaging.sendMessage("content.scan", undefined, to),
  );
  return answer?.value ?? null;
}
