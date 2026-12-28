import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PageView } from "@/lib/protocol";

type FramesView = Omit<PageView, "about">;

/**
 * The panel and the toast, displayed over the page: two pages of the extension in frames, inside
 * a closed shadow root. The site cannot read them nor style them. Styles are set one by one
 * because a `<style>` element could be refused by the security policy of the site.
 */

const PANEL_WIDTH = 360;
const TOAST_WIDTH = 380;
const MARGIN = 12;
const RADIUS = "12px";
const SHADOW = "0 8px 32px rgb(0 0 0 / 0.28)";
/** Some applications rebuild the whole document: put the frames back, but never fight. */
const MAX_REATTACH = 5;
/** Height used if the toast never tells its own. */
const FALLBACK_HEIGHT = 180;
const FALLBACK_MS = 2_500;

type Styles = Record<string, string>;

function applyStyles(element: HTMLElement, styles: Styles): void {
  for (const [name, value] of Object.entries(styles)) {
    element.style.setProperty(name, value, "important");
  }
}

/** Free height for a toast, whatever it asks for. */
export function clampHeight(height: unknown, windowHeight: number): number | null {
  return typeof height === "number" && Number.isFinite(height) && height >= 0
    ? Math.min(Math.ceil(height), Math.max(0, windowHeight - 2 * MARGIN))
    : null;
}

/** Place of the toast: left of the panel when there is room for both, else above it. */
export function toastPlace(panel: PageView["panel"], windowWidth: number) {
  const width = Math.min(TOAST_WIDTH, windowWidth - 2 * MARGIN);
  const taken = panel === "floating" ? PANEL_WIDTH + MARGIN : panel === "docked" ? PANEL_WIDTH : 0;
  const fits = taken + width + 2 * MARGIN <= windowWidth;
  return { width, right: MARGIN + (fits ? taken : 0) };
}

/** Narrows the page, and gives back exactly what its `<html>` had. */
function createNarrowing(root: HTMLElement) {
  let before: { value: string; priority: string; hadStyle: boolean } | null = null;
  return {
    set(on: boolean) {
      const { style } = root;
      if (on && !before) {
        before = {
          value: style.getPropertyValue("margin-right"),
          priority: style.getPropertyPriority("margin-right"),
          hadStyle: root.hasAttribute("style"),
        };
        style.setProperty("margin-right", `${PANEL_WIDTH}px`, "important");
      } else if (!on && before) {
        style.removeProperty("margin-right");
        if (before.value) {
          style.setProperty("margin-right", before.value, before.priority);
        } else if (!before.hadStyle && root.getAttribute("style") === "") {
          root.removeAttribute("style");
        }
        before = null;
      }
    },
  };
}

export interface Frames {
  show(view: FramesView): void;
}

/** `titles`: names of the frames for screen readers. */
export function createFrames(
  ctx: ContentScriptContext,
  titles: { panel: string; toast: string },
): Frames {
  const extensionOrigin = new URL(browser.runtime.getURL("/toast.html")).origin;
  const narrowing = createNarrowing(document.documentElement);
  let view: FramesView = { panel: "closed", toast: false };
  let host: HTMLElement | null = null;
  let root: ShadowRoot | null = null;
  let panel: HTMLIFrameElement | null = null;
  let toast: HTMLIFrameElement | null = null;
  let toastHeight: number | null = null;
  let reattached = 0;

  const createFrame = (page: "/panel.html" | "/toast.html", title: string) => {
    const frame = document.createElement("iframe");
    frame.src = browser.runtime.getURL(page);
    frame.title = title;
    applyStyles(frame, {
      position: "fixed",
      border: "0",
      margin: "0",
      padding: "0",
      background: "transparent",
      "z-index": "2147483647",
    });
    root?.append(frame);
    return frame;
  };

  const attach = () => {
    if (!host) {
      host = document.createElement("div");
      applyStyles(host, { all: "initial" });
      root = host.attachShadow({ mode: "closed" });
    }
    if (!host.isConnected) {
      document.documentElement.append(host);
    }
  };

  const placePanel = () => {
    if (!panel) {
      return;
    }
    const docked = view.panel === "docked";
    const gap = docked ? "0px" : `${MARGIN}px`;
    applyStyles(panel, {
      top: gap,
      right: gap,
      bottom: gap,
      left: "auto",
      width: `min(${PANEL_WIDTH}px, calc(100vw - ${docked ? 0 : 2 * MARGIN}px))`,
      height: docked ? "100%" : `calc(100% - ${2 * MARGIN}px)`,
      "border-radius": docked ? "0" : RADIUS,
      "box-shadow": docked ? "0 0 0 1px rgb(0 0 0 / 0.15)" : SHADOW,
    });
  };

  const placeToast = () => {
    if (!toast) {
      return;
    }
    const { width, right } = toastPlace(view.panel, window.innerWidth);
    // 0: the toast has nothing to say yet.
    const height = clampHeight(toastHeight, window.innerHeight) || null;
    applyStyles(toast, {
      right: `${right}px`,
      bottom: `${MARGIN}px`,
      width: `${width}px`,
      height: `${height ?? FALLBACK_HEIGHT}px`,
      // Not displayed at a wrong size while it loads. Never `visibility: hidden` nor an empty
      // frame: Chrome stops drawing those, and the toast could not measure itself any more.
      opacity: height === null ? "0" : "1",
      "pointer-events": height === null ? "none" : "auto",
      "border-radius": RADIUS,
      "box-shadow": SHADOW,
    });
  };

  const removeToast = () => {
    toast?.remove();
    toast = null;
    toastHeight = null;
  };

  const waitForHeight = (frame: HTMLIFrameElement) => {
    ctx.setTimeout(() => {
      if (toast === frame && toastHeight === null) {
        toastHeight = FALLBACK_HEIGHT;
        placeToast();
      }
    }, FALLBACK_MS);
  };

  const update = () => {
    const hasPanel = view.panel !== "closed";
    if (!hasPanel && !view.toast) {
      removeToast();
      panel = null;
      host?.remove();
      host = root = null;
      narrowing.set(false);
      return;
    }
    attach();
    if (hasPanel) {
      panel ??= createFrame("/panel.html", titles.panel);
    } else {
      panel?.remove();
      panel = null;
    }
    if (!view.toast) {
      removeToast();
    } else if (!toast) {
      toast = createFrame("/toast.html", titles.toast);
      waitForHeight(toast);
    }
    narrowing.set(view.panel === "docked");
    placePanel();
    placeToast();
  };

  ctx.addEventListener(window, "message", (event) => {
    if (!toast || event.source !== toast.contentWindow || event.origin !== extensionOrigin) {
      return;
    }
    const data: unknown = event.data;
    if (typeof data === "object" && data !== null && "source" in data && "height" in data) {
      const height = clampHeight(data.height, Number.MAX_SAFE_INTEGER);
      if (data.source === "reading-tracker" && height !== null) {
        toastHeight = height;
        placeToast();
      }
    }
  });
  ctx.addEventListener(window, "resize", placeToast);

  const observer = new MutationObserver(() => {
    if (host && !host.isConnected && reattached < MAX_REATTACH) {
      reattached += 1;
      toastHeight = null; // The frames load again.
      attach();
      placeToast();
      if (toast) {
        waitForHeight(toast);
      }
    }
  });
  // `document` too: some pages replace their `<html>` element.
  observer.observe(document, { childList: true });
  observer.observe(document.documentElement, { childList: true });

  ctx.onInvalidated(() => {
    observer.disconnect();
    view = { panel: "closed", toast: false };
    update();
  });

  return {
    show(next) {
      view = next;
      update();
    },
  };
}
