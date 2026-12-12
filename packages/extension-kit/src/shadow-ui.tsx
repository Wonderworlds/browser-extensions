import { PortalContainerProvider } from "@repo/ui/lib/portal";
import { type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
  type ShadowRootContentScriptUiOptions,
} from "wxt/utils/content-script-ui/shadow-root";

/** `Omit` that keeps union members apart (WXT options are a union on `position`). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type MountShadowUiOptions = DistributiveOmit<
  ShadowRootContentScriptUiOptions<Root>,
  "onMount" | "onRemove"
> & {
  /** The React tree to render inside the shadow root. */
  children: ReactNode;
  /** Adds the `dark` class to the UI container. */
  dark?: boolean;
};

/**
 * Mounts a React tree inside a Shadow DOM so the host page's CSS cannot leak in and ours
 * cannot leak out. The content script must import its CSS and use `cssInjectionMode: "ui"`.
 * Portals (dialogs, menus, tooltips) render inside the shadow root too.
 * The UI is unmounted automatically when the content script context is invalidated.
 */
export async function mountShadowUi(
  ctx: ContentScriptContext,
  { children, dark = false, ...options }: MountShadowUiOptions,
): Promise<ShadowRootContentScriptUi<Root>> {
  const ui = await createShadowRootUi<Root>(ctx, {
    ...options,
    onMount(container) {
      container.classList.add("font-sans", "text-foreground");
      if (dark) {
        container.classList.add("dark");
      }
      const root = createRoot(container);
      root.render(
        <StrictMode>
          <PortalContainerProvider container={container}>{children}</PortalContainerProvider>
        </StrictMode>,
      );
      return root;
    },
    onRemove(root) {
      root?.unmount();
    },
  });
  ui.mount();
  ctx.onInvalidated(() => ui.remove());
  return ui;
}
