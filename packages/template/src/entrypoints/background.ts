import { createLogger } from "@repo/extension-kit/logger";
import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { formatBadgeText } from "@/lib/badge";
import { messaging } from "@/lib/protocol";
import { clickCount } from "@/lib/storage";

const log = createLogger("background");

/**
 * MV3 service worker: it can be stopped at any time, so it keeps no state in memory and
 * registers every listener synchronously.
 */
export default defineBackground(() => {
  messaging.onMessage("incrementClicks", async ({ by }) => {
    const next = (await clickCount.getValue()) + by;
    await clickCount.setValue(next);
    return next;
  });

  messaging.onMessage("resetClicks", async () => {
    await clickCount.setValue(0);
    return 0 as const;
  });

  clickCount.watch((count) => {
    void browser.action.setBadgeText({ text: formatBadgeText(count) });
  });

  browser.runtime.onInstalled.addListener(({ reason }) => {
    log.info("installed", reason);
  });
});
