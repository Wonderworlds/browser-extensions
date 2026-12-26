import type { MouseEvent } from "react";

/** Ctrl, cmd or middle click opens a new tab, a plain click stays in the current one. */
export function openProps(open: (newTab: boolean) => void) {
  return {
    onClick: (event: MouseEvent) => {
      event.preventDefault();
      open(event.ctrlKey || event.metaKey);
    },
    // A middle click only triggers `auxclick`.
    onAuxClick: (event: MouseEvent) => {
      if (event.button === 1) {
        event.preventDefault();
        open(true);
      }
    },
  };
}
