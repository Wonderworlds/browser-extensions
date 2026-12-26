import { cn } from "@repo/ui/lib/utils";
import { useState } from "react";

/** Up to two initials, shown when a work has no cover or when the site refuses to serve it. */
export function initials(title: string): string {
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();
}

/** Decorative: the title is always displayed next to it. */
export function WorkCover({
  title,
  cover,
  className,
}: {
  title: string;
  cover: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-muted text-muted-foreground text-xs",
        className,
      )}
    >
      {cover && failed !== cover ? (
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions: load failure, not a user action
        <img
          src={cover}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailed(cover)}
        />
      ) : (
        initials(title)
      )}
    </span>
  );
}
