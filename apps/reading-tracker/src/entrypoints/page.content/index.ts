import { createLogger } from "@repo/extension-kit/logger";
import { defineContentScript } from "wxt/utils/define-content-script";
import { libraryItemOf, listsItem, MAIN_LIST } from "@/lib/lists";
import type { Library, PageAnalysis } from "@/lib/model";
import { isLaterChapter } from "@/lib/page/address";
import { type PageReading, pageUrl } from "@/lib/page/analyse";
import { scanLists } from "@/lib/page/scan";
import { messaging, type PageView } from "@/lib/protocol";
import { settings } from "@/lib/storage";
import { readElsewhere } from "./elsewhere";
import { createFollower } from "./follower";
import { createFrames } from "./frames";
import { watchNext } from "./next-watch";
import { createPick } from "./pick";
import { createReader } from "./reader";
import { createRestorer } from "./restore";
import { FRAME_TITLES } from "./texts";

const log = createLogger("page");
const INSTALLED = Symbol.for("reading-tracker.installed");
const ADDRESS_MS = 1_000;

type Marked = typeof globalThis & { [INSTALLED]?: boolean };

/** The background can be asleep or updated: the page must never see it. */
const quietly = <T>(promise: Promise<T>): Promise<T | null> =>
  promise.catch((error: unknown) => {
    log.debug("message not delivered", error);
    return null;
  });

/** Handler that has nothing to answer. */
const done = (action: () => void): null => {
  action();
  return null;
};

const siteOf = (library: Library) =>
  library.sites.find((site) => site.origins.includes(location.origin));

/** The library shown by the window of the page. */
const currentLibrary = async () => {
  const lists = await listsItem.getValue();
  return libraryItemOf(
    lists.length === 1 ? MAIN_LIST : await messaging.sendMessage("page.list", undefined),
  );
};

/** The user started to follow the work after the page was loaded. */
function isFollowed(library: Library, { key }: PageAnalysis): boolean {
  const site = siteOf(library);
  return (
    site?.enabled === true &&
    site.measure === "pages" &&
    Object.values(library.works).some((work) =>
      work.sources.some((source) => source.siteId === site.id && source.key === key),
    )
  );
}

/**
 * Injected by the background into the pages of the followed sites only (registration "runtime",
 * host permission granted per site). It reads the page and displays the frames of the extension.
 */
export default defineContentScript({
  registration: "runtime",

  main(ctx) {
    const scope = globalThis as Marked;
    if (window.top !== window || scope[INSTALLED]) {
      return;
    }
    scope[INSTALLED] = true;

    let url = pageUrl(location.href);
    /** Address already told to the background. */
    let announced: string | null = null;
    /** Address left by a change without loading. */
    let previousUrl: string | null = null;
    let following = false;
    let unwatch: (() => void) | null = null;
    let watches = 0;
    const stopWatching = () => {
      watches += 1;
      unwatch?.();
      unwatch = null;
    };

    const titles = { ...FRAME_TITLES.fr };
    void quietly(
      settings.getValue().then(({ language }) => Object.assign(titles, FRAME_TITLES[language])),
    );
    const frames = createFrames(ctx, titles);
    const selectors = async () =>
      (
        await quietly(
          currentLibrary()
            .then((item) => item.getValue())
            .then(siteOf),
        )
      )?.selectors ?? {};
    const reader = createReader(ctx, {
      selectors,
      onRead: (reading, first) => void tellSeen(reading, first),
    });
    const follower = createFollower(ctx, {
      findZone: reader.findZone,
      onProgress: (progressUrl, { page, pages, ratio }, end) =>
        void quietly(
          messaging.sendMessage("page.progress", { url: progressUrl, page, pages, ratio, end }),
        ),
    });
    const restorer = createRestorer(ctx, follower.zone, follower.setHeld);
    const next = watchNext(ctx, (from) => {
      follower.flush();
      if (announced !== pageUrl(from)) {
        // Left before it was read: the chapter would not be counted.
        announced = pageUrl(from);
        void quietly(messaging.sendMessage("page.seen", reader.readNow(from).analysis));
      }
      void quietly(messaging.sendMessage("page.next", { url: pageUrl(from) }));
    });
    const pick = createPick(
      ctx,
      (picked) => void quietly(messaging.sendMessage("page.picked", picked)),
    );

    const setChapter = ({ analysis, zone }: PageReading) =>
      follower.setChapter({
        url: analysis.url,
        identity: analysis.chapter === null ? analysis.url : `${analysis.key} ${analysis.chapter}`,
        number: analysis.chapter,
        zone,
      });

    const setFollowing = (follow: boolean, analysis: PageAnalysis) => {
      stopWatching();
      following = follow;
      follower.setEnabled(follow && analysis.hasZone);
      if (!follow && analysis.kind === "chapter" && analysis.key !== null) {
        void quietly(watchFollowed(analysis));
      }
    };
    /** The library is known a little later: the work may already be followed by then. */
    async function watchFollowed(analysis: PageAnalysis) {
      const own = watches;
      const item = await currentLibrary();
      const check = (library: Library) => {
        if (own === watches && isFollowed(library, analysis)) {
          setFollowing(true, analysis);
        }
      };
      if (own === watches) {
        unwatch = item.watch(check);
        check(await item.getValue());
      }
    }

    async function tellSeen(reading: PageReading, first: boolean) {
      const { analysis } = reading;
      setChapter(reading);
      if (first && previousUrl && isLaterChapter(previousUrl, url) && reader.hasPassed()) {
        void quietly(messaging.sendMessage("page.next", { url: previousUrl }));
      }
      previousUrl = null;
      announced = analysis.url;
      const answer = await quietly(messaging.sendMessage("page.seen", analysis));
      if (!answer || ctx.isInvalid || analysis.url !== url) {
        return;
      }
      setFollowing(answer.follow, analysis);
      if (answer.scrollTo && first) {
        restorer.scrollTo(answer.scrollTo);
      }
    }

    let views = 0;
    let toast = false;
    const show = ({ about, ...view }: PageView) => {
      views += 1;
      // The background may not know this page yet: its question is about the one just left.
      if (about === null || about === url) {
        toast = view.toast;
      }
      frames.show({ ...view, toast });
    };
    const showView = async () => {
      const before = views;
      const view = await quietly(messaging.sendMessage("page.view", undefined));
      // A newer view can arrive before this answer.
      if (view && ctx.isValid && views === before) {
        show(view);
      }
    };

    const checkAddress = () => {
      const now = pageUrl(location.href);
      if (now === url) {
        return;
      }
      follower.flush();
      follower.setEnabled(false);
      restorer.stop();
      stopWatching();
      previousUrl = url;
      url = now;
      void reader.start(true);
    };

    messaging.onMessage("content.view", (view) => done(() => show(view)));
    messaging.onMessage("content.analyse", async () => {
      const reading = await reader.refresh();
      setChapter(reading);
      // The user may just have shown where the reading area is.
      setFollowing(following, reading.analysis);
      return reading.analysis;
    });
    messaging.onMessage("content.learn", async ({ url: workUrl }) =>
      readElsewhere(workUrl, await selectors()),
    );
    messaging.onMessage("content.scan", () => scanLists(document, location.href));
    messaging.onMessage("content.pick", ({ target, ...texts }) =>
      done(() => pick.start(target, texts)),
    );
    messaging.onMessage("content.cancelPick", () => done(pick.cancel));
    messaging.onMessage("content.scrollTo", (to) => done(() => restorer.scrollTo(to)));

    ctx.addEventListener(window, "wxt:locationchange", ({ newUrl }) => {
      next.addressChanged(newUrl.href);
      // This event can come just before the address really changes.
      ctx.setTimeout(checkAddress, 50);
    });
    ctx.setInterval(checkAddress, ADDRESS_MS);
    // Page kept by the browser and displayed again by "back": this tab showed another one since.
    ctx.addEventListener(window, "pageshow", ({ persisted }) => {
      if (persisted) {
        void showView();
        void reader.start(false);
      }
    });

    ctx.onInvalidated(() => {
      scope[INSTALLED] = false;
      stopWatching();
      try {
        messaging.removeAllListeners();
      } catch {
        // The extension was removed: its APIs are already gone.
      }
    });

    void showView();
    void reader.start(false);
  },
});
