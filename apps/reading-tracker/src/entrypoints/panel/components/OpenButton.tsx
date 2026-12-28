import { Button } from "@repo/ui/components/button";
import type { ComponentProps } from "react";
import { usePanel, wantsNewTab } from "../lib/use-panel";

/**
 * Opens a work in the current tab; ctrl, cmd or middle click opens a new one, like a link. It is
 * not a link because the address is chosen by the background when it is pressed.
 */
export function OpenButton({
  workId,
  chapter,
  siteId,
  ...props
}: Omit<ComponentProps<typeof Button>, "onClick" | "onAuxClick" | "onMouseDown"> & {
  workId: string;
  chapter?: number;
  siteId?: string;
}) {
  const { actions } = usePanel();
  const open = (newTab: boolean) =>
    void actions.open(workId, {
      newTab,
      ...(chapter === undefined ? {} : { chapter }),
      ...(siteId === undefined ? {} : { siteId }),
    });
  return (
    <Button
      type="button"
      {...props}
      onClick={(event) => open(wantsNewTab(event))}
      onAuxClick={(event) => {
        if (event.button === 1) {
          open(true);
        }
      }}
      onMouseDown={(event) => {
        if (event.button === 1) {
          event.preventDefault(); // No automatic scrolling.
        }
      }}
    />
  );
}
