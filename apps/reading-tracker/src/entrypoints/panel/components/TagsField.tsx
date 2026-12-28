import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Input } from "@repo/ui/components/input";
import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import type { Tag, Work } from "@/lib/model";
import { tagValue } from "@/lib/text";
import { usePanel } from "../lib/use-panel";

/** Tags of a work: several can be checked in the list of the library, or created. */
export function TagsField({ work, tags }: { work: Work; tags: readonly Tag[] }) {
  const { actions } = usePanel();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const labels = new Map(tags.map((tag) => [tag.value, tag.label]));

  const change = (add: string[], remove: string[]) =>
    void actions.run({ type: "tagWorks", ids: [work.id], add, remove });

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: only follows the focus and Escape
    // biome-ignore lint/a11y/noStaticElementInteractions: same
    <div
      className="flex flex-col gap-2"
      onBlur={(event) => {
        // Without a new target the window itself lost the focus. A click on a label gives it to
        // what is around, such as the tab that holds this field.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next) && !next.contains(event.currentTarget)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <span id={`${id}-label`} className="font-medium text-sm">
        {t("sheetTags")}
      </span>
      {work.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {work.tags.map((value) => {
            const label = labels.get(value) ?? value;
            return (
              <li key={value} className="min-w-0">
                <Badge variant="secondary" className="max-w-full py-1 pr-1 pl-2.5">
                  <span className="truncate">{label}</span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="size-5 rounded-full"
                    aria-label={t("sheetTagRemove", [label])}
                    onClick={() => change([], [value])}
                  >
                    <XIcon />
                  </Button>
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
      <div className="relative">
        <Button
          ref={trigger}
          id={`${id}-trigger`}
          variant="outline"
          className="w-full justify-between font-normal"
          aria-labelledby={`${id}-label ${id}-trigger`}
          aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined}
          onClick={() => setOpen(!open)}
        >
          {t("sheetTagChoose")}
          <ChevronDownIcon className="opacity-50" />
        </Button>
        {open && (
          <>
            {/* A click outside may land on nothing that takes the focus. */}
            <div
              aria-hidden="true"
              className="fixed inset-0 z-10"
              onPointerDown={() => setOpen(false)}
            />
            <div
              id={`${id}-list`}
              className="absolute inset-x-0 top-full z-20 mt-1 rounded-md border bg-popover p-2 text-popover-foreground shadow-md"
            >
              <TagList selected={work.tags} tags={tags} onChange={change} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TagList({
  selected,
  tags,
  onChange,
}: {
  selected: readonly string[];
  tags: readonly Tag[];
  onChange: (add: string[], remove: string[]) => void;
}) {
  const [text, setText] = useState("");
  const typed = tagValue(text);
  const sorted = useMemo(() => tags.toSorted((a, b) => a.label.localeCompare(b.label)), [tags]);
  const shown = sorted.filter((tag) => tag.value.includes(typed));
  const canCreate = typed !== "" && !tags.some((tag) => tag.value === typed);

  return (
    <>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter: creates the tag, or checks the one that already has this value.
          if (typed) {
            onChange([text.trim()], []);
            setText("");
          }
        }}
      >
        <Input
          autoFocus
          aria-label={t("optFindTag")}
          placeholder={t("optFindTag")}
          value={text}
          maxLength={100}
          autoComplete="off"
          className="text-sm"
          onChange={(event) => setText(event.target.value)}
        />
        {canCreate && (
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-auto min-h-8 justify-start whitespace-normal text-left"
          >
            <PlusIcon />
            {t("optCreateTag", text.trim())}
          </Button>
        )}
      </form>
      {tags.length === 0 && !typed && (
        <p className="px-1 pt-2 text-muted-foreground text-xs">{t("sheetTagNone")}</p>
      )}
      {shown.length > 0 && (
        <ul className="mt-1 max-h-56 overflow-y-auto">
          {shown.map((tag) => (
            <TagOption
              key={tag.value}
              tag={tag}
              checked={selected.includes(tag.value)}
              onChange={(on) => onChange(on ? [tag.label] : [], on ? [] : [tag.value])}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function TagOption({
  tag,
  checked,
  onChange,
}: {
  tag: Tag;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <li>
      <label
        htmlFor={id}
        className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-1.5 text-sm hover:bg-accent"
      >
        <Checkbox id={id} checked={checked} onCheckedChange={(on) => onChange(on === true)} />
        <span className="min-w-0 break-words">{tag.label}</span>
      </label>
    </li>
  );
}
