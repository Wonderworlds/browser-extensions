import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { PlusIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { plural, t } from "@/lib/i18n";
import { type Library, MAX_TYPES, type WorkType } from "@/lib/model";
import { countByType } from "@/lib/work-types";
import { runCommand } from "./actions";
import { useOpenList } from "./list-context";
import { Box, Line, Section } from "./Section";
import { TypeNameDialog } from "./TypeNameDialog";

/** Value of the choices: an empty one is not allowed. */
const NONE = "none";

const countText = (count: number): string =>
  count === 0
    ? t("optWorksNone")
    : plural(count, t("optWorksOne", String(count)), t("optWorksMany", String(count)));

type Asked = { kind: "add" } | { kind: "rename" | "remove"; type: WorkType };

/** The types of the list. The one that a site gives to its works is in the settings of the site. */
export function TypesSection({ library }: { library: Library }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const { types, sites } = library;
  const { name: list } = useOpenList();
  const counts = useMemo(
    () => countByType(types, Object.values(library.works)),
    [types, library.works],
  );
  const close = () => setAsked(null);
  const remove = (type: WorkType) => {
    if (counts.has(type.id) || sites.some((site) => site.typeId === type.id)) {
      setAsked({ kind: "remove", type });
    } else {
      void runCommand({ type: "removeType", id: type.id, to: null }, t("typeRemoved", type.name));
    }
  };
  return (
    <Section title={list ? t("typesOf", list) : t("typesTitle")} count={types.length}>
      <p className="text-muted-foreground text-sm">{t("typesText")}</p>
      {types.length > 0 && (
        <Box>
          {types.map((type) => (
            <Line key={type.id} title={type.name} text={countText(counts.get(type.id) ?? 0)}>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t("typeRenameOne", type.name)}
                  onClick={() => setAsked({ kind: "rename", type })}
                >
                  {t("typeRename")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  aria-label={t("typeRemoveOne", type.name)}
                  onClick={() => remove(type)}
                >
                  {t("typeRemove")}
                </Button>
              </div>
            </Line>
          ))}
        </Box>
      )}
      <Button
        size="sm"
        className="self-start"
        disabled={types.length >= MAX_TYPES}
        onClick={() => setAsked({ kind: "add" })}
      >
        <PlusIcon />
        {t("typeAdd")}
      </Button>
      {asked?.kind === "remove" && (
        <RemoveDialog
          type={asked.type}
          others={types.filter((type) => type.id !== asked.type.id)}
          count={counts.get(asked.type.id) ?? 0}
          onClose={close}
        />
      )}
      {(asked?.kind === "add" || asked?.kind === "rename") && (
        <TypeNameDialog
          types={types}
          type={asked.kind === "rename" ? asked.type : null}
          onClose={close}
        />
      )}
    </Section>
  );
}

export const typeChanged = (count: number, name: string): string => {
  const values = [String(count), name];
  return plural(count, t("typeChangedOne", values), t("typeChangedMany", values));
};

/** A type in use is replaced, by another one or by none. */
function RemoveDialog({
  type,
  others,
  count,
  onClose,
}: {
  type: WorkType;
  others: readonly WorkType[];
  count: number;
  onClose: () => void;
}) {
  const id = useId();
  const [to, setTo] = useState(NONE);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("typeRemoveAsk", type.name)}</DialogTitle>
          <DialogDescription>
            {count === 0
              ? t("typeRemoveSites")
              : plural(
                  count,
                  t("typeRemoveWorksOne", String(count)),
                  t("typeRemoveWorksMany", String(count)),
                )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id}>{t("typeReplace")}</Label>
          <Select value={to} onValueChange={setTo}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {others.map((other) => (
                <SelectItem key={other.id} value={other.id}>
                  {other.name}
                </SelectItem>
              ))}
              <SelectItem value={NONE}>{t("typeNone")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onClose();
              void runCommand(
                { type: "removeType", id: type.id, to: to === NONE ? null : to },
                t("typeRemoved", type.name),
              );
            }}
          >
            {t("typeRemove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
