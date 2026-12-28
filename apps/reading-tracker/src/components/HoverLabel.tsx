import { cn } from "@repo/ui/lib/utils";

/**
 * Name of an icon, which widens it under the mouse or with the keyboard. The button or the link
 * around it needs the class "group".
 */
export function HoverLabel({ children, open = false }: { children: string; open?: boolean }) {
  return (
    <span
      className={cn(
        "grid grid-cols-[0fr] transition-[grid-template-columns] duration-200 group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] motion-reduce:transition-none",
        open && "grid-cols-[1fr]",
      )}
    >
      <span className="overflow-hidden whitespace-nowrap">
        <span className="pl-2">{children}</span>
      </span>
    </span>
  );
}
