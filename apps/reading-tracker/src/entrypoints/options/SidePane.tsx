import { Button } from "@repo/ui/components/button";
import { XIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { t } from "@/lib/i18n";

/** Pane over the right side of the library, which stays usable next to it. */
export function SidePane({
  title,
  onClose,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Always in sight, under what scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const pane = useRef<HTMLElement>(null);

  useEffect(() => {
    const before = document.activeElement;
    const element = pane.current;
    (element?.querySelector("input") ?? element)?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) {
        before.focus();
      }
    };
  }, []);

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape closes the pane
    <aside
      ref={pane}
      tabIndex={-1}
      aria-label={title}
      className="fixed inset-y-0 right-0 z-20 flex w-[340px] max-w-full flex-col border-l bg-card shadow-xl outline-none"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
        }
      }}
    >
      <header className="flex min-h-13 items-center gap-2 border-b py-2 pr-3 pl-4">
        <h2 className="min-w-0 flex-1 break-words font-semibold text-[15px] leading-tight">
          {title}
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label={t("optCloseTags")} onClick={onClose}>
          <XIcon />
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{children}</div>
      {footer && <footer className="border-t px-4 py-3">{footer}</footer>}
    </aside>
  );
}
