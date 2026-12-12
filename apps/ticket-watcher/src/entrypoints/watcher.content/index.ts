import { createLogger } from "@repo/extension-kit/logger";
import { defineContentScript } from "wxt/utils/define-content-script";
import { runCheck } from "@/lib/check";
import { messaging } from "@/lib/protocol";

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
    messaging.onMessage("check", (request) =>
      runCheck(request, {
        document,
        location,
        fetch: (url, init) => fetch(url, init),
        parseHtml: (html) => parser.parseFromString(html, "text/html"),
        sleep: (ms) => new Promise((resolve) => ctx.setTimeout(resolve, ms)),
        now: () => Date.now(),
      }),
    );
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
