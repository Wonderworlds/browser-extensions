import { Button } from "@repo/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import { ChevronDownIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import { STATE_KEYS } from "@/components/work-text";
import { plural, t } from "@/lib/i18n";
import { isProtected, listName, type ReadingList } from "@/lib/lists";
import type { Library, WorkState } from "@/lib/model";
import { runCommand } from "./actions";
import { useOpenList } from "./list-context";
import { MoveDialog } from "./MoveDialog";
import { typeChanged } from "./TypesSection";

/** "To start" is not offered: it would contradict the chapters already read. */
const STATES = ["reading", "paused", "done"] as const satisfies readonly WorkState[];

type CountKeys = [
  one: "optSelectedOne" | "optStateChangedOne" | "optRemovedOne",
  many: "optSelectedMany" | "optStateChangedMany" | "optRemovedMany",
];
const counted = (count: number, [one, many]: CountKeys): string =>
  plural(count, t(one, String(count)), t(many, String(count)));

export function SelectionBar({
  library,
  ids,
  total,
  onSelectAll,
  onEditTags,
  onClear,
}: {
  library: Library;
  ids: string[];
  /** Works that match, on all the pages. */
  total: number;
  onSelectAll: () => void;
  onEditTags: () => void;
  onClear: () => void;
}) {
  const { others } = useOpenList();
  const [target, setTarget] = useState<ReadingList | null>(null);
  const setState = async (state: WorkState) => {
    const message = counted(ids.length, ["optStateChangedOne", "optStateChangedMany"]);
    if (await runCommand({ type: "setState", ids, state }, message)) {
      onClear();
    }
  };
  const setType = async (typeId: string | null, name: string) => {
    if (await runCommand({ type: "setType", ids, typeId }, typeChanged(ids.length, name))) {
      onClear();
    }
  };
  const remove = async () => {
    const message = counted(ids.length, ["optRemovedOne", "optRemovedMany"]);
    if (await runCommand({ type: "removeWorks", ids }, message)) {
      onClear();
    }
  };
  return (
    <section
      aria-label={t("optSelection")}
      className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted py-1.5 pr-2 pl-3.5"
    >
      <p role="status" className="mr-2 font-medium text-sm">
        {counted(ids.length, ["optSelectedOne", "optSelectedMany"])}
      </p>
      {ids.length < total && (
        <Button variant="link" size="sm" className="px-1" onClick={onSelectAll}>
          {t("optSelectEvery", String(total))}
        </Button>
      )}
      <Button size="sm" onClick={onEditTags}>
        {t("optEditTags")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            {t("optChangeState")}
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {STATES.map((state) => (
            <DropdownMenuItem key={state} onSelect={() => void setState(state)}>
              {t(STATE_KEYS[state])}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {library.types.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              {t("typeChange")}
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-72">
            {library.types.map(({ id, name }) => (
              <DropdownMenuItem key={id} onSelect={() => void setType(id, name)}>
                <span className="truncate">{name}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onSelect={() => void setType(null, t("typeNone"))}>
              {t("typeNone")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {others.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              {t("moveTo")}
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-72">
            {others.map((list) => (
              <DropdownMenuItem key={list.id} onSelect={() => setTarget(list)}>
                <span className="min-w-0 flex-1 truncate">{listName(list)}</span>
                {isProtected(list) && <LockIcon aria-label={t("listLocked")} />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {target && (
        <MoveDialog
          library={library}
          ids={ids}
          to={target}
          onClose={(moved) => {
            setTarget(null);
            if (moved) {
              onClear();
            }
          }}
        />
      )}
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        onClick={() => void remove()}
      >
        {t("remove")}
      </Button>
      <Button variant="ghost" size="sm" className="ml-auto" onClick={onClear}>
        {t("optUnselect")}
      </Button>
    </section>
  );
}
