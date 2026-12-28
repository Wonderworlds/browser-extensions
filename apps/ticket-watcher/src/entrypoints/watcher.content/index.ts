import { createLogger } from "@repo/extension-kit/logger";
import { startPicker } from "@repo/extension-kit/picker";
import { defineContentScript } from "wxt/utils/define-content-script";
import { detectBlocked } from "@/lib/blocked";
import { type CheckEnv, previewRequest, runCheck } from "@/lib/check";
import { takeSnapshot } from "@/lib/fast/snapshot";
import { messaging } from "@/lib/protocol";
import { pickRequestCandidates } from "@/lib/requests";

const log = createLogger("watcher");
const INSTALLED = Symbol.for("ticket-watcher.installed");
const HIGHLIGHT_MS = 8_000;

type Marked = typeof globalThis & { [INSTALLED]?: boolean };

/**
 * Injected by the background into watched tabs only (registration "runtime", host
 * permission granted per site). It reads pages; it never clicks or types anything.
 */
export default defineContentScript({
  registration: "runtime",

  main(ctx) {
    const scope = globalThis as Marked;
    if (scope[INSTALLED]) {
      return; // Injected again into the same page: the first copy already answers.
    }
    scope[INSTALLED] = true;
    ctx.onInvalidated(() => {
      scope[INSTALLED] = false;
      messaging.removeAllListeners();
    });

    const parser = new DOMParser();
    messaging.onMessage("ping", () => true as const);
    const env: CheckEnv = {
      document,
      location,
      fetch: (url, init) => fetch(url, init),
      parseHtml: (html) => parser.parseFromString(html, "text/html"),
      sleep: (ms) => new Promise((resolve) => ctx.setTimeout(resolve, ms)),
      now: () => Date.now(),
    };
    messaging.onMessage("check", (request) => runCheck(request, env));
    // Requests the page already made: read from the Performance API, nothing is intercepted.
    messaging.onMessage("listRequests", () =>
      pickRequestCandidates(
        performance.getEntriesByType("resource") as PerformanceResourceTiming[],
        location.origin,
      ),
    );
    messaging.onMessage("snapshot", async ({ zone, settleMs }) => {
      await env.sleep(settleMs); // Let scripts of the freshly loaded page render.
      return {
        snapshot: takeSnapshot(document, zone),
        blocked: detectBlocked(document, null, location.href),
      };
    });
    messaging.onMessage("pickElement", (texts) => {
      startPicker(ctx, texts, (selector) => {
        messaging.sendMessage("zonePicked", { selector }).catch((error: unknown) => {
          log.warn("picked zone not saved", error);
        });
      });
      return true;
    });
    messaging.onMessage("preview", ({ url, rolling }) => previewRequest(url, rolling, env));
    messaging.onMessage("highlight", ({ selector }) => {
      let element: HTMLElement | null = null;
      try {
        element = document.querySelector<HTMLElement>(selector);
      } catch (error) {
        log.warn("invalid highlight selector", error);
      }
      if (!element) {
        return false;
      }
      const { outline, outlineOffset } = element.style;
      element.style.outline = "4px solid #16a34a";
      element.style.outlineOffset = "4px";
      element.scrollIntoView({ block: "center", behavior: "smooth" });
      const target = element;
      const restore = () => {
        target.style.outline = outline;
        target.style.outlineOffset = outlineOffset;
      };
      ctx.setTimeout(restore, HIGHLIGHT_MS);
      ctx.onInvalidated(restore);
      return true;
    });
  },
});
