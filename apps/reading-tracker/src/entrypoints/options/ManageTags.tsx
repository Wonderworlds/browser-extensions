import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { PencilIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { plural, t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { tagValue } from "@/lib/text";
import { runCommand } from "./actions";
import { type TagCount, toggle } from "./library-view";
import { SidePane } from "./SidePane";
import { TagButton, TagList } from "./TagList";

/** All the tags: rename one, merge it (rename to an existing one), delete one or several. */
export function ManageTags({
  library,
  tags,
  onClose,
  onRenamed,
}: {
  library: Library;
  tags: readonly TagCount[];
  onClose: () => void;
  onRenamed: (from: string, to: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [marked, setMarked] = useState<readonly string[]>([]);
  const chosen = tags.filter((tag) => marked.includes(tag.value));
  return (
    <SidePane
      title={t("optManageTags")}
      onClose={onClose}
      footer={
        chosen.length > 0 && (
          <DeleteTags library={library} tags={chosen} onCancel={() => setMarked([])} />
        )
      }
    >
      <TagList
        tags={tags}
        className="-mx-2 min-h-0 flex-1"
        tools={(shown) => {
          const values = shown.map((tag) => tag.value);
          const all = values.length > 0 && values.every((value) => marked.includes(value));
          return (
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-muted-foreground text-xs">{t("optTagsMark")}</p>
              <Button
                variant="link"
                className="h-7 p-0 text-xs underline"
                disabled={values.length === 0}
                onClick={() =>
                  setMarked(
                    all
                      ? marked.filter((value) => !values.includes(value))
                      : [...new Set([...marked, ...values])],
                  )
                }
              >
                {t(all ? "tagsNone" : "tagsAll")}
              </Button>
            </div>
          );
        }}
      >
        {(tag) =>
          editing === tag.value ? (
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
            <div className="flex items-center gap-1">
              <TagButton
                label={tag.label}
                count={tag.count}
                mark={marked.includes(tag.value) ? "check" : null}
                pressed={marked.includes(tag.value)}
                onClick={() => setMarked(toggle(marked, tag.value))}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("optRenameTag", tag.label)}
                title={t("optRenameTag", tag.label)}
                onClick={() => setEditing(tag.value)}
              >
                <PencilIcon />
              </Button>
            </div>
          )
        }
      </TagList>
    </SidePane>
  );
}

/** Names what is deleted, even when the search hides it, and tells how many works change. */
function DeleteTags({
  library,
  tags,
  onCancel,
}: {
  library: Library;
  tags: readonly TagCount[];
  onCancel: () => void;
}) {
  const values = tags.map((tag) => tag.value);
  const names = tags.map((tag) => tag.label).join(", ");
  const used = Object.values(library.works).filter((work) =>
    work.tags.some((tag) => values.includes(tag)),
  ).length;
  const count = String(tags.length);
  const remove = async (button: HTMLElement) => {
    const pane = button.closest("aside");
    await runCommand(
      { type: "deleteTags", values },
      tags.length === 1 ? t("optTagDeleted", names) : t("optTagsDeleted", count),
    );
    pane?.querySelector("input")?.focus(); // The button is gone with the tags.
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div role="status">
        <p title={names} className="line-clamp-2 break-words font-medium text-sm">
          {names}
        </p>
        <p className="text-muted-foreground text-xs">
          {used === 0
            ? t("optTagsUnused")
            : plural(used, t("optTagsUsedOne", String(used)), t("optTagsUsedMany", String(used)))}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          variant="destructive"
          size="sm"
          onClick={(event) => void remove(event.currentTarget)}
        >
          {plural(tags.length, t("optDeleteTagsOne", count), t("optDeleteTagsMany", count))}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {t("optUnselect")}
        </Button>
      </div>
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
      className="flex flex-col gap-1.5 px-2 py-2.5"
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
