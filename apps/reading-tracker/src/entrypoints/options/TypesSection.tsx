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
import { type Library, MAX_TYPES, type Site, type WorkType } from "@/lib/model";
import { countByType, knownType } from "@/lib/work-types";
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

/** The types of the list, then the one that each site gives to its new works. */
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
      {types.length > 0 && sites.length > 0 && (
        <div className="mt-2 flex flex-col gap-3">
          <div>
            <h3 className="font-medium text-sm">{t("typeBySite")}</h3>
            <p className="text-muted-foreground text-sm">{t("typeBySiteText")}</p>
          </div>
          <Box>
            {sites.map((site) => (
              <SiteType key={site.id} site={site} library={library} />
            ))}
          </Box>
        </div>
      )}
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

function SiteType({ site, library }: { site: Site; library: Library }) {
  const { types, works } = library;
  const typeId = knownType(types, site.typeId);
  const name = types.find((type) => type.id === typeId)?.name;
  const own = Object.values(works).filter((work) =>
    work.sources.some((source) => source.siteId === site.id),
  );
  const untyped = own.filter((work) => knownType(types, work.typeId) === null);
  const count = String(untyped.length);
  return (
    <div>
      <Line title={site.name} text={countText(own.length)}>
        <Select
          value={typeId ?? NONE}
          onValueChange={(value) =>
            void runCommand({
              type: "editSite",
              id: site.id,
              patch: { typeId: value === NONE ? null : value },
            })
          }
        >
          <SelectTrigger size="sm" aria-label={t("typeOfSite", site.name)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {types.map((type) => (
              <SelectItem key={type.id} value={type.id}>
                {type.name}
              </SelectItem>
            ))}
            <SelectItem value={NONE}>{t("typeAsk")}</SelectItem>
          </SelectContent>
        </Select>
      </Line>
      {typeId !== null && name !== undefined && untyped.length > 0 && (
        <div className="mx-4 mb-3 flex flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2">
          <p className="min-w-0 flex-1 basis-56 text-[13px]">
            {plural(untyped.length, t("typeMissingOne", count), t("typeMissingMany", count))}
          </p>
          <Button
            size="sm"
            variant="outline"
            aria-label={t("typeGiveOn", [name, site.name])}
            onClick={() =>
              void runCommand(
                { type: "setType", ids: untyped.map((work) => work.id), typeId },
                typeChanged(untyped.length, name),
              )
            }
          >
            {t("typeGive", name)}
          </Button>
        </div>
      )}
    </div>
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
