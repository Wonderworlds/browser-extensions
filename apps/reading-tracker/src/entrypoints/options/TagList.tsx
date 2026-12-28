import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { cn } from "@repo/ui/lib/utils";
import { CheckIcon, MinusIcon } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { t } from "@/lib/i18n";
import type { Tag } from "@/lib/model";
import { fold } from "@/lib/text";

/** Tags with a search field: to filter the library, or to manage them. */
export function TagList<T extends Tag>({
  tags,
  className,
  tools,
  children,
}: {
  tags: readonly T[];
  /** Size of the list, which scrolls. */
  className?: string;
  /** Between the field and the list; receives the tags found. */
  tools?: (shown: readonly T[]) => ReactNode;
  /** Draws a tag. */
  children: (tag: T) => ReactNode;
}) {
  const [text, setText] = useState("");
  const wanted = fold(text.trim());
  const shown = tags.filter(({ label }) => fold(label).includes(wanted));
  return (
    <>
      {/* First: it takes the focus when the menu or the pane opens. */}
      <Input
        type="search"
        aria-label={t("optTagSearch")}
        placeholder={t("optTagSearch")}
        className="mb-1.5 h-8 shrink-0 text-sm"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {tools?.(shown)}
      <div
        className={cn(
          "overflow-y-auto [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]",
          className,
        )}
      >
        {shown.map((tag) => (
          <Fragment key={tag.value}>{children(tag)}</Fragment>
        ))}
        {shown.length === 0 && (
          <p role="status" className="px-2 py-1.5 text-muted-foreground text-sm">
            {t(tags.length === 0 ? "optNoTags" : "optTagNoMatch")}
          </p>
        )}
      </div>
    </>
  );
}

/** A tag with its mark, its name and its number of works. */
export function TagButton({
  label,
  count,
  mark,
  said,
  pressed,
  onClick,
}: {
  label: string;
  count: number;
  mark: "check" | "minus" | null;
  /** The mark, for screen readers, when it is not a simple choice. */
  said?: string | undefined;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={pressed}
      className="h-auto min-h-8 w-full min-w-0 shrink justify-start gap-2.5 whitespace-normal px-2 text-left font-normal"
      onClick={onClick}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input [&_svg]:size-3.5",
          mark === "check" && "border-primary bg-primary text-primary-foreground",
          mark === "minus" && "border-destructive bg-destructive text-white",
        )}
      >
        {mark === "check" && <CheckIcon />}
        {mark === "minus" && <MinusIcon />}
      </span>
      <span
        className={cn(
          "min-w-0 break-words",
          mark === "minus" && "text-muted-foreground line-through",
        )}
      >
        {label}
      </span>
      {said && <span className="sr-only">{said}</span>}
      <span className="ml-auto text-muted-foreground text-xs tabular-nums">{count}</span>
    </Button>
  );
}
