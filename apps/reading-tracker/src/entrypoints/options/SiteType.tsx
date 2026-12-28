import { Button } from "@repo/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { plural, t } from "@/lib/i18n";
import type { Library, Site } from "@/lib/model";
import { knownType, typeName } from "@/lib/work-types";
import { runCommand } from "./actions";
import { typeChanged } from "./TypesSection";

/** Value of the choice: an empty one is not allowed. */
const NONE = "none";

/** Type given to the works added from a site, then to the ones that have none yet. */
export function SiteType({ site, library }: { site: Site; library: Library }) {
  const { types, works } = library;
  const typeId = knownType(types, site.typeId);
  const name = typeName(types, typeId);
  const untyped = Object.values(works).filter(
    (work) =>
      work.sources.some((source) => source.siteId === site.id) &&
      knownType(types, work.typeId) === null,
  );
  const count = String(untyped.length);
  if (types.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium text-[13px]">{t("toastSiteType")}</p>
          <p className="text-muted-foreground text-xs">{t("typeBySiteText")}</p>
        </div>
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
      </div>
      {typeId !== null && name !== null && untyped.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2">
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
