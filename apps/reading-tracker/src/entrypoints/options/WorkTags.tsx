import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { tagValue } from "@/lib/text";
import { runCommand } from "./actions";
import { type TagCount, tagState } from "./library-view";
import { SidePane } from "./SidePane";
import { TriStateCheckbox } from "./TriStateCheckbox";

/** Tags of one or several works: checked for all, for some of them, or for none. */
export function WorkTags({
  ids,
  library,
  tags,
  onClose,
}: {
  ids: readonly string[];
  library: Library;
  tags: readonly TagCount[];
  onClose: () => void;
}) {
  const fieldId = useId();
  const [text, setText] = useState("");
  const works = ids.flatMap((id) => library.works[id] ?? []);
  const typed = tagValue(text);
  const known = tags.some((tag) => tag.value === typed);
  const canCreate = typed !== "" && !known;

  const change = (add: string[], remove: string[]) =>
    runCommand({ type: "tagWorks", ids: works.map((work) => work.id), add, remove });

  /** Enter: creates the tag, or adds the one that already has this value. */
  const submit = async () => {
    if (typed && works.length > 0 && (await change([text.trim()], []))) {
      setText("");
    }
  };
  const [first] = works;
  return (
    <SidePane
      title={
        works.length === 1 && first
          ? t("optTagsOf", first.title)
          : t("optTagsOfMany", String(works.length))
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Label htmlFor={fieldId} className="text-[13px]">
          {t("optFindTag")}
        </Label>
        <Input
          id={fieldId}
          autoComplete="off"
          maxLength={100}
          placeholder={t("optTagName")}
          className="text-sm"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {canCreate && (
          <Button type="submit" variant="outline" className="justify-start whitespace-normal">
            <PlusIcon aria-hidden="true" />
            {t("optCreateTag", text.trim())}
          </Button>
        )}
      </form>
      <ul className="mt-2.5">
        {tags
          .filter((tag) => tag.value.includes(typed))
          .map((tag) => (
            <li key={tag.value} className="border-b">
              <TagOption
                tag={tag}
                works={works}
                onChange={(on) => void change(on ? [tag.label] : [], on ? [] : [tag.value])}
              />
            </li>
          ))}
      </ul>
    </SidePane>
  );
}

function TagOption({
  tag,
  works,
  onChange,
}: {
  tag: TagCount;
  works: readonly Work[];
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  const { checked, count } = tagState(works, tag.value);
  return (
    <div className="flex min-h-10 items-center gap-2.5">
      <TriStateCheckbox
        id={id}
        checked={checked}
        onCheckedChange={() => onChange(checked !== true)}
      />
      <Label htmlFor={id} className="min-w-0 flex-1 py-2 font-normal">
        <span className="min-w-0 flex-1 break-words">{tag.label}</span>
        {checked === "indeterminate" && (
          <span className="text-muted-foreground text-xs">
            {t("optTagPart", [String(count), String(works.length)])}
          </span>
        )}
      </Label>
    </div>
  );
}
