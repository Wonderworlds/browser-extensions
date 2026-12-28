import { Input } from "@repo/ui/components/input";
import { cn } from "@repo/ui/lib/utils";
import { SearchIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { typeName } from "@/lib/work-types";
import { WorkCover } from "./WorkCover";
import { buildSearchIndex, searchWorks } from "./work-search";
import { progressLine } from "./work-text";

const MAX_RECENT = 5;
const MAX_RESULTS = 50;

export interface WorkPickerProps {
  library: Library;
  /** Works highlighted under "Suggestions" while nothing is typed, best first. */
  suggestions: readonly Work[];
  onPick: (work: Work) => void;
  /** Work already chosen: shown in the field. */
  value?: Work | null;
  id?: string;
}

interface Section {
  title: string;
  works: Work[];
}

/** Searchable field that filters the library (titles, alternative titles, sagas). */
export function WorkPicker({ library, suggestions, onPick, value = null, id }: WorkPickerProps) {
  const ownId = useId();
  const listId = `${ownId}-list`;
  const optionId = (index: number) => `${ownId}-option-${index}`;
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(value === null);
  const [active, setActive] = useState(0);

  const index = useMemo(() => buildSearchIndex(library), [library]);
  const typed = query ?? "";
  const sections = useMemo<Section[]>(() => {
    if (typed.trim()) {
      const works = searchWorks(index, typed).slice(0, MAX_RESULTS);
      return [{ title: t("workPickerResults"), works }];
    }
    const suggested = new Set(suggestions.map((work) => work.id));
    const recent = index
      .filter((item) => !suggested.has(item.work.id))
      .slice(0, MAX_RECENT)
      .map((item) => item.work);
    return [
      { title: t("workPickerSuggestions"), works: [...suggestions] },
      { title: t("workPickerResults"), works: recent },
    ];
  }, [index, suggestions, typed]);
  const options = sections.flatMap((section) => section.works);
  const current = Math.min(active, options.length - 1);

  useEffect(() => {
    if (open && current > 0) {
      list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }
  }, [open, current]);

  const close = () => {
    setQuery(null);
    setActive(0);
    setOpen(false);
  };

  const pick = (work: Work) => {
    close();
    onPick(work);
  };

  const move = (step: number) => {
    if (!open) {
      setOpen(true);
    } else if (options.length > 0) {
      setActive((current + step + options.length) % options.length);
    }
  };

  const pickActive = () => {
    const work = open ? options[current] : undefined;
    if (work) {
      pick(work);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Enter: pickActive, // Never submits the form around the field.
      Escape: open ? close : undefined,
    }[event.key];
    // While composing (Japanese, Korean...), these keys belong to the input method.
    if (action && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      action();
    }
  };

  let position = -1;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="absolute top-2.5 left-3 size-4 text-muted-foreground"
        />
        <Input
          id={id}
          role="combobox"
          aria-label={id ? undefined : t("workPickerLabel")}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && options.length > 0 ? optionId(current) : undefined}
          autoComplete="off"
          placeholder={t("workPickerPlaceholder")}
          className="pl-9 text-sm"
          value={query ?? value?.title ?? ""}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={t("workPickerLabel")}
        hidden={!open || options.length === 0}
        className="max-h-52 overflow-y-auto"
      >
        {sections
          .filter((section) => section.works.length > 0)
          .map((section) => (
            // biome-ignore lint/a11y/useSemanticElements: a listbox group is not a fieldset
            <div key={section.title} role="group" aria-label={section.title}>
              <p aria-hidden="true" className="py-1.5 font-semibold text-muted-foreground text-xs">
                {section.title}
              </p>
              {section.works.map((work) => {
                position += 1;
                const at = position;
                return (
                  <WorkOption
                    key={work.id}
                    id={optionId(at)}
                    work={work}
                    type={typeName(library.types, work.typeId)}
                    active={at === current}
                    onHover={() => setActive(at)}
                    onPick={() => pick(work)}
                  />
                );
              })}
            </div>
          ))}
      </div>
      {open && options.length === 0 && (
        <p role="status" className="py-2 text-muted-foreground text-sm">
          {t("workPickerNone")}
        </p>
      )}
    </div>
  );
}

function WorkOption({
  id,
  work,
  type,
  active,
  onHover,
  onPick,
}: {
  id: string;
  work: Work;
  type: string | null;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard is handled by the combobox
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={active}
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-md p-1.5",
        active && "bg-accent text-accent-foreground",
      )}
      onMouseMove={onHover}
      onMouseDown={(event) => event.preventDefault()} // Keeps the focus in the field.
      onClick={onPick}
    >
      <WorkCover title={work.title} cover={work.cover} className="h-10 w-7" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-sm">{work.title}</span>
        <span className="truncate text-muted-foreground text-xs">
          {[type, progressLine(work)].filter(Boolean).join(" · ")}
        </span>
      </span>
    </div>
  );
}
