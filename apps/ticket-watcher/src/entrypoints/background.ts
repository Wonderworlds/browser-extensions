import { createLogger } from "@repo/extension-kit/logger";
import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import {
  acknowledge,
  createWatcher,
  discoverRequests,
  editWatcher,
  ensureInjected,
  focus,
  moveToWindow,
  onTabRemoved,
  parseNotificationId,
  pause,
  previewRequest,
  REMINDER_PREFIX,
  remind,
  remove,
  resume,
  syncResources,
  testAlert,
  testSpec,
  tick,
  WATCHDOG_ALARM,
} from "@/lib/engine";
import {
  acknowledgeFast,
  FAST_REMINDER_ALARM,
  fastTick,
  focusFast,
  onFastTabRemoved,
  remindFast,
  startFast,
  stopFast,
  updateFast,
} from "@/lib/fast/engine";
import { FAST_ID } from "@/lib/model";
import { setTickHandler } from "@/lib/platform";
import { messaging } from "@/lib/protocol";
import { fastSettings, watchers } from "@/lib/storage";

const log = createLogger("background");

const onTick = async (at: number) => {
  await Promise.all([tick(at), fastTick(at)]);
  return true;
};

/**
 * Chrome: MV3 service worker, stopped at any time, so it keeps no state in memory and registers
 * every listener synchronously. Firefox: MV2 persistent background page that runs the clock
 * itself (see `lib/platform.ts`). The logic lives in `lib/engine.ts`.
 */
export default defineBackground({
  persistent: { firefox: true },
  main: () => {
    setTickHandler((at) => {
      void onTick(at).catch((error: unknown) => log.error("tick failed", error));
    });
    messaging.onMessage("tick", ({ at }) => onTick(at));
    messaging.onMessage("fastStart", ({ tabId, url, title, ...settings }) =>
      startFast({ tabId, url, title }, settings),
    );
    messaging.onMessage("fastUpdate", (settings) => updateFast(settings));
    messaging.onMessage("pickZone", async ({ tabId, hint, done }) => {
      await ensureInjected(tabId);
      await browser.tabs.update(tabId, { active: true });
      return messaging.sendMessage("pickElement", { hint, done }, tabId);
    });
    messaging.onMessage("zonePicked", async ({ selector }) => {
      await fastSettings.setValue({ ...(await fastSettings.getValue()), zone: selector });
      return true;
    });
    messaging.onMessage("fastStop", () => stopFast());
    messaging.onMessage("fastAcknowledge", () => acknowledgeFast());
    messaging.onMessage("fastFocus", () => focusFast());
    messaging.onMessage("createWatcher", async ({ tabId, url, title }) => ({
      id: await createWatcher(tabId, url, title),
    }));
    messaging.onMessage("updateWatcher", ({ id, patch }) => editWatcher(id, patch));
    messaging.onMessage("pauseWatcher", ({ id }) => pause(id));
    messaging.onMessage("resumeWatcher", ({ id }) => resume(id));
    messaging.onMessage("deleteWatcher", ({ id }) => remove(id));
    messaging.onMessage("focusWatcher", ({ id }) => focus(id));
    messaging.onMessage("moveToWindow", ({ id }) => moveToWindow(id));
    messaging.onMessage("acknowledge", ({ id }) => acknowledge(id));
    messaging.onMessage("testAlert", () => testAlert());
    messaging.onMessage("discoverRequests", ({ id }) => discoverRequests(id));
    messaging.onMessage("previewRequest", ({ id, url, rolling }) =>
      previewRequest(id, url, rolling),
    );
    messaging.onMessage("testSpec", ({ id, spec }) => testSpec(id, spec));

    watchers.watch((list) => {
      void syncResources(list).catch((error: unknown) => log.error("sync failed", error));
    });

    browser.alarms.onAlarm.addListener(({ name }) => {
      if (name === WATCHDOG_ALARM) {
        // Fallback clock: revives the offscreen document if Chrome closed it.
        void watchers
          .getValue()
          .then(syncResources)
          .then(() => tick());
      } else if (name === FAST_REMINDER_ALARM) {
        void remindFast();
      } else if (name.startsWith(REMINDER_PREFIX)) {
        void remind(name.slice(REMINDER_PREFIX.length));
      }
    });

    browser.notifications.onClicked.addListener((notificationId) => {
      const target = parseNotificationId(notificationId);
      if (target?.watcherId === FAST_ID) {
        void focusFast().then(() => acknowledgeFast());
      } else if (target) {
        void focus(target.watcherId).then(() => acknowledge(target.watcherId));
      }
    });
    browser.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
      const target = parseNotificationId(notificationId);
      if (!target) {
        return;
      }
      if (target.watcherId === FAST_ID) {
        void (buttonIndex === 0 ? focusFast() : Promise.resolve(true)).then(() =>
          acknowledgeFast(),
        );
        return;
      }
      void (buttonIndex === 0 ? focus(target.watcherId) : Promise.resolve(true)).then(() =>
        acknowledge(target.watcherId),
      );
    });

    browser.tabs.onRemoved.addListener((tabId) => {
      void onTabRemoved(tabId);
      void onFastTabRemoved(tabId);
    });

    const start = () => {
      void browser.alarms.create(WATCHDOG_ALARM, { periodInMinutes: 0.5 });
      void watchers.getValue().then(syncResources);
    };
    browser.runtime.onStartup.addListener(start);
    browser.runtime.onInstalled.addListener(({ reason }) => {
      log.info("installed", reason);
      start();
    });
  },
});
