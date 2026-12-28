import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { useEffect, useId, useRef, useState } from "react";
import { plural, t } from "@/lib/i18n";
import { tagValue } from "@/lib/text";
import { runCommand } from "./actions";
import type { TagCount } from "./library-view";
import { SidePane } from "./SidePane";

const countText = (count: number): string =>
  count === 0
    ? t("optWorksNone")
    : plural(count, t("optWorksOne", String(count)), t("optWorksMany", String(count)));

/** All the tags: rename, merge (rename to an existing one) and delete. */
export function ManageTags({
  tags,
  onClose,
  onRenamed,
}: {
  tags: readonly TagCount[];
  onClose: () => void;
  onRenamed: (from: string, to: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <SidePane title={t("optManageTags")} onClose={onClose}>
      {tags.length === 0 && <p className="text-muted-foreground text-sm">{t("optNoTags")}</p>}
      <ul className="-mt-2">
        {tags.map((tag) => (
          <li key={tag.value} className="border-b">
            {editing === tag.value ? (
              <RenameTag
                tag={tag}
                tags={tags}
                onDone={(value) => {
                  setEditing(null);
                  if (value !== null) {
                    onRenamed(tag.value, value);
                  }
                }}
              />
            ) : (
              <TagRow tag={tag} onEdit={() => setEditing(tag.value)} />
            )}
          </li>
        ))}
      </ul>
    </SidePane>
  );
}

function TagRow({ tag, onEdit }: { tag: TagCount; onEdit: () => void }) {
  const remove = () =>
    runCommand({ type: "deleteTag", value: tag.value }, t("optTagDeleted", tag.label));
  return (
    <div className="flex min-h-12 items-center gap-1 py-1">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-sm">{tag.label}</p>
        <p className="text-muted-foreground text-xs">{countText(tag.count)}</p>
      </div>
      <Button variant="ghost" size="sm" aria-label={t("optRenameTag", tag.label)} onClick={onEdit}>
        {t("optRename")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        aria-label={t("optDeleteTag", tag.label)}
        onClick={() => void remove()}
      >
        {t("optDelete")}
      </Button>
    </div>
  );
}

function RenameTag({
  tag,
  tags,
  onDone,
}: {
  tag: TagCount;
  tags: readonly TagCount[];
  /** New value of the tag, null when nothing changed. */
  onDone: (value: string | null) => void;
}) {
  const hintId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(tag.label);
  const label = text.trim();
  const value = tagValue(text);
  const same = tags.find((other) => other.value === value && other.value !== tag.value);

  useEffect(() => field.current?.select(), []);

  const submit = async () => {
    if (!value) {
      return;
    }
    if (label === tag.label) {
      onDone(null);
      return;
    }
    const message = same
      ? t("optTagMerged", [tag.label, same.label])
      : t("optTagRenamed", [tag.label, label]);
    if (await runCommand({ type: "renameTag", value: tag.value, label }, message)) {
      onDone(value);
    }
  };
  const count = String(tag.count);
  return (
    <form
      className="flex flex-col gap-1.5 py-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-2">
        <Input
          ref={field}
          aria-label={t("optNewName")}
          aria-describedby={hintId}
          maxLength={100}
          className="text-sm"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation(); // Leaves the field, not the pane.
              onDone(null);
            }
          }}
        />
        <Button type="submit" disabled={!value}>
          {same ? t("optMerge") : t("optRename")}
        </Button>
      </div>
      <p id={hintId} role="status" className="text-muted-foreground text-xs">
        {same
          ? t("optMergeHint", same.label)
          : plural(tag.count, t("optRenameHintOne", count), t("optRenameHintMany", count))}
      </p>
    </form>
  );
}
