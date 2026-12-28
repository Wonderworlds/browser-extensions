import type { TabState, Toast } from "../tab-state";
import { keyOf } from "./facts";
import { chapterToken, jumpToken, OFFERS, offerToken } from "./questions";
import { settle } from "./reading";
import { transact } from "./store";

/** "Not now": the question closed is not asked again in this tab. */
function closedToken({ toast, analysis, siteId }: TabState): string | null {
  if (!toast || !analysis) {
    return null;
  }
  if (OFFERS.includes(toast.kind)) {
    const key = keyOf(analysis);
    return siteId && key ? offerToken(siteId, key) : null;
  }
  if (toast.kind === "jump") {
    return jumpToken(toast.workId, toast.chapter);
  }
  return toast.kind === "unknownChapter" ? chapterToken(analysis.url) : null;
}

export function showToast(tabId: number, toast: Toast | null): Promise<void> {
  return transact(tabId, async (transaction) => {
    const tab = await transaction.tab(tabId);
    if (toast) {
      await transaction.setTab(tabId, { ...tab, toast });
      return;
    }
    const token = closedToken(tab);
    if (token) {
      await transaction.dismiss(tabId, token);
    }
    await settle(transaction, tabId, { ...tab, toast: null });
  });
}
