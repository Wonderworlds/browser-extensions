import { startPicker } from "@repo/extension-kit/picker";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { imageUrl, textOf } from "@/lib/page/dom";
import { firstNumber } from "@/lib/page/numbers";
import type { Picked, PickTarget } from "@/lib/tab-state";

/** Image of an element: itself, inside it, or in its background. */
function pickedImage(element: Element): string | null {
  const image = element.matches("img") ? element : element.querySelector("img");
  const url = imageUrl(image, location.href);
  if (url) {
    return url;
  }
  const background = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(element).backgroundImage);
  try {
    const { href, protocol } = new URL(background?.[1] ?? "", location.href);
    return background && /^https?:$/.test(protocol) && href.length <= 4_000 ? href : null;
  } catch {
    return null;
  }
}

export function readPicked(
  target: PickTarget,
  selector: string,
  element: Element,
): Omit<Picked, "at"> {
  const own = textOf(element);
  const text = own || (element.getAttribute("alt") ?? element.getAttribute("title") ?? "");
  return {
    target,
    selector,
    text: text.trim().slice(0, 500),
    image: pickedImage(element),
    number: firstNumber(text),
  };
}

export function createPick(
  ctx: ContentScriptContext,
  onPicked: (picked: Omit<Picked, "at"> | null) => void,
) {
  let close: (() => void) | null = null;
  return {
    start(target: PickTarget, texts: { hint: string; done: string }) {
      close = startPicker(
        ctx,
        texts,
        (selector, element) => {
          close = null;
          onPicked(readPicked(target, selector, element));
        },
        () => {
          close = null;
          onPicked(null);
        },
      );
    },
    cancel() {
      close?.();
      close = null;
    },
  };
}
