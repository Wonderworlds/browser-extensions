import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { isLaterChapter } from "@/lib/page/address";
import { nextControl } from "@/lib/page/next";

/** Time left to the site to open the next chapter after an ambiguous control. */
const CONFIRM_MS = 5_000;

const isTyping = (target: EventTarget | undefined) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Calls `onNext` once per page when the user goes to the next chapter with the site's control. */
export function watchNext(ctx: ContentScriptContext, onNext: (url: string) => void) {
  let doubt: { url: string; at: number } | null = null;
  let told: string | null = null;

  const tell = (url: string) => {
    if (told !== url) {
      told = url;
      onNext(url);
    }
  };

  ctx.addEventListener(
    document,
    "click",
    (event) => {
      const [target] = event.composedPath();
      if (!event.isTrusted || !(target instanceof Element)) {
        return;
      }
      const control = nextControl(target, location.href);
      if (control === "sure") {
        tell(location.href);
      } else if (control === "maybe") {
        doubt = { url: location.href, at: Date.now() };
      }
    },
    { capture: true },
  );

  ctx.addEventListener(
    document,
    "keydown",
    (event) => {
      const isPlain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
      const isNext = event.key === "ArrowRight" && isPlain && event.isTrusted;
      if (isNext && !isTyping(event.composedPath()[0])) {
        doubt = { url: location.href, at: Date.now() };
      }
    },
    { capture: true },
  );

  return {
    /** The address changes, or is about to: confirms or forgets an ambiguous control. */
    addressChanged(to: string) {
      if (doubt && Date.now() - doubt.at < CONFIRM_MS && isLaterChapter(doubt.url, to)) {
        tell(doubt.url);
      }
      doubt = null;
      told = null;
    },
  };
}
