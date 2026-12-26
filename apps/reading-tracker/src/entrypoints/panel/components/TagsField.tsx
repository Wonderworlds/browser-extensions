import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { PlusIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import type { Tag, Work } from "@/lib/model";
import { tagValue } from "@/lib/text";
import { usePanel } from "../lib/use-panel";

const MAX_SUGGESTIONS = 6;

export function TagsField({ work, tags }: { work: Work; tags: readonly Tag[] }) {
  const { actions } = usePanel();
  const id = useId();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [message, setMessage] = useState("");

  const labels = new Map(tags.map((tag) => [tag.value, tag.label]));
  const typed = tagValue(text);
  const suggestions = focused
    ? tags
        .filter((tag) => !work.tags.includes(tag.value) && tag.value.includes(typed))
        .slice(0, MAX_SUGGESTIONS)
    : [];

  const change = (add: string[], remove: string[]) =>
    void actions.run({ type: "tagWorks", ids: [work.id], add, remove });

  const add = (label: string) => {
    const value = tagValue(label);
    if (!value) {
      return;
    }
    setText("");
    if (work.tags.includes(value)) {
      setMessage(t("sheetTagTwice", [labels.get(value) ?? label.trim()]));
      return;
    }
    setMessage("");
    change([label.trim()], []);
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: only follows the focus of its controls
    // biome-ignore lint/a11y/noStaticElementInteractions: same
    <div
      className="flex flex-col gap-2"
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
    >
      <Label htmlFor={id}>{t("sheetTags")}</Label>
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
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add(text);
        }}
      >
        <Input
          id={id}
          value={text}
          maxLength={100}
          autoComplete="off"
          placeholder={t("sheetTagNew")}
          className="text-sm"
          onChange={(event) => {
            setText(event.target.value);
            setMessage("");
          }}
        />
        <Button type="submit" variant="outline">
          {t("sheetTagAdd")}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <ul aria-label={t("sheetTagSuggestions")} className="flex flex-wrap gap-1.5">
          {suggestions.map((tag) => (
            <li key={tag.value}>
              <Button
                variant="outline"
                size="xs"
                className="rounded-full"
                onClick={() => add(tag.label)}
              >
                <PlusIcon />
                {tag.label}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-muted-foreground text-xs empty:hidden">
        {message}
      </p>
    </div>
  );
}
