import { browser } from "wxt/browser";
import { t } from "../i18n";
import { MAIN_LIST } from "../lists";
import { log } from "./log";
import { transact } from "./store";

const COLOR = "#737373";

/** Dot on the icon where another list than the default one is open. Never says which one. */
export async function markTabs(tabIds: readonly number[]): Promise<void> {
  await Promise.all(
    tabIds.map(async (tabId) => {
      try {
        const listId = await transact(tabId, (transaction) => transaction.listOf(tabId));
        const other = listId !== null && listId !== MAIN_LIST;
        await browser.action.setBadgeBackgroundColor({ tabId, color: COLOR });
        await browser.action.setBadgeText({ tabId, text: other ? "•" : "" });
        await browser.action.setTitle({
          tabId,
          title: t(other ? "actionOtherList" : "actionTitle"),
        });
      } catch (error) {
        log.debug("icon not marked", error); // The tab was just closed.
      }
    }),
  );
}

/** Browsers forget the mark at each page. Nothing to do for the default list. */
export async function markNewPage(tabId: number): Promise<void> {
  const listId = await transact(tabId, (transaction) => transaction.listOf(tabId));
  if (listId !== null && listId !== MAIN_LIST) {
    await markTabs([tabId]);
  }
}
