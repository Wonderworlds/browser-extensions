import { createContext, type ReactNode, useContext } from "react";

const PortalContainerContext = createContext<HTMLElement | undefined>(undefined);

/**
 * Where overlay components (Dialog, Select, DropdownMenu, Tooltip...) render their portal.
 * Defaults to `document.body`; content-script UIs set it to their shadow-root container so
 * overlays stay inside the Shadow DOM and keep their styles.
 */
export function PortalContainerProvider({
  container,
  children,
}: {
  container: HTMLElement | undefined;
  children: ReactNode;
}) {
  return <PortalContainerContext value={container}>{children}</PortalContainerContext>;
}

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext);
}
