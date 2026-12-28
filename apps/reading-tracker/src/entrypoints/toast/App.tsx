import { useRef } from "react";
import { useLibrary, useListId, useTabId, useTabState } from "@/lib/hooks";
import { asksRating } from "@/lib/tab-state";
import { useTheme } from "@/lib/use-theme";
import { ToastView } from "./ToastView";
import { useReportedHeight } from "./use-frame";

/**
 * Fills the frame that the content script displays over the page: the frame has the rounded
 * corners and the shadow. Shows nothing without a toast, since any site could display this page.
 */
export function App() {
  useTheme();
  const frame = useRef<HTMLElement>(null);
  useReportedHeight(frame);
  const tabId = useTabId();
  const [state, stateLoaded] = useTabState(tabId);
  const [library, libraryLoaded] = useLibrary(useListId(tabId));
  const { toast } = state;
  // A frame inside the page (an advertisement for instance) must not get the toast of the tab.
  const isNested = window.parent !== window.top;

  return (
    <main ref={frame} className="bg-popover text-popover-foreground">
      {!isNested && toast && stateLoaded && libraryLoaded && (
        <ToastView
          // A comment being written stays when the page changes its address.
          key={`${asksRating(toast) ? "" : state.url} ${JSON.stringify(toast)}`}
          toast={toast}
          state={state}
          library={library}
        />
      )}
    </main>
  );
}
