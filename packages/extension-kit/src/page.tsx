import { Toaster } from "@repo/ui/components/sonner";
import { TooltipProvider } from "@repo/ui/components/tooltip";
import { type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";

/**
 * Renders an extension page (popup, options, side panel...) into `#root` with the providers
 * every page needs. The page's entry must import `@repo/ui/theme.css`.
 */
export function mountPage(app: ReactNode, rootId = "root"): Root {
  const container = document.getElementById(rootId);
  if (!container) {
    throw new Error(`mountPage: #${rootId} not found in ${location.pathname}`);
  }
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <TooltipProvider>
        {app}
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </StrictMode>,
  );
  return root;
}
