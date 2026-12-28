import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { PlusIcon, XIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import { suggestVersions } from "@/lib/match";
import type { Library, Work } from "@/lib/model";
import { versionsOf } from "@/lib/versions";
import { typeName } from "@/lib/work-types";
import { WorkPicker } from "./WorkPicker";
import { progressLine } from "./work-text";

export interface VersionsProps {
  work: Work;
  /** The whole list: the versions have other types. */
  library: Library;
  /** Runs the command, then says what was done. false when it failed. */
  run: (command: Command, message: string) => Promise<boolean>;
  onOpen: (work: Work) => void;
}

/** The same story in other types: each version keeps its progress and its rating. */
export function Versions({ work, library, run, onOpen }: VersionsProps) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const versions = versionsOf(library, work);
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h3 id={id} className="font-medium text-sm leading-none">
        {t("versions")}
      </h3>
      {versions.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {versions.map((version) => (
            <li
              key={version.id}
              className="flex items-center gap-2 rounded-md border py-1.5 pl-2.5"
            >
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="flex w-full min-w-0 items-center gap-2">
                  <Badge variant="secondary" className="max-w-24 shrink-0">
                    <span className="truncate">
                      {typeName(library.types, version.typeId) ?? t("typeNone")}
                    </span>
                  </Badge>
                  <span className="truncate text-sm" title={version.title}>
                    {version.title}
                  </span>
                </span>
                <span className="text-muted-foreground text-xs">{progressLine(version)}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t("versionOpen", version.title)}
                onClick={() => onOpen(version)}
              >
                {t("versionSee")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("versionUnlink", version.title)}
                title={t("versionUnlink", version.title)}
                onClick={() =>
                  void run({ type: "unlinkVersion", id: version.id }, t("versionUnlinked"))
                }
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <AddVersion work={work} library={library} run={run} onClose={() => setAdding(false)} />
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start border-dashed"
          onClick={() => setAdding(true)}
        >
          <PlusIcon />
          {t("versionAdd")}
        </Button>
      )}
    </section>
  );
}

function AddVersion({
  work,
  library,
  run,
  onClose,
}: Omit<VersionsProps, "onOpen"> & { onClose: () => void }) {
  const group = useMemo(() => [work, ...versionsOf(library, work)], [work, library]);
  const others = useMemo(() => {
    const taken = new Set(group.map((item) => item.id));
    const works = Object.entries(library.works).filter(([id]) => !taken.has(id));
    return { ...library, works: Object.fromEntries(works) };
  }, [group, library]);
  const suggestions = useMemo(() => suggestVersions(library, work), [library, work]);
  const missing = library.types.filter((type) => !group.some((item) => item.typeId === type.id));
  const save = async (command: Command, message: string) => {
    if (await run(command, message)) {
      onClose();
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-md border border-dashed p-2.5">
      <WorkPicker
        library={others}
        suggestions={suggestions}
        onPick={(other) =>
          void save(
            {
              type: "linkVersions",
              id: work.id,
              otherId: other.id,
              newId: crypto.randomUUID(),
            },
            t("versionsLinked"),
          )
        }
      />
      {missing.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs">{t("versionCreate")}</p>
          <div className="flex flex-wrap gap-1.5">
            {missing.map((type) => (
              <Button
                key={type.id}
                type="button"
                variant="outline"
                size="sm"
                className="max-w-full"
                aria-label={t("versionCreateIn", type.name)}
                onClick={() =>
                  void save(
                    {
                      type: "addVersion",
                      id: work.id,
                      newId: crypto.randomUUID(),
                      typeId: type.id,
                    },
                    t("versionCreated", type.name),
                  )
                }
              >
                <span className="truncate">{type.name}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
      <Button type="button" variant="ghost" size="sm" className="self-start" onClick={onClose}>
        {t("cancel")}
      </Button>
    </div>
  );
}
