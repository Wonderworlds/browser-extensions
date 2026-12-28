import { Button } from "@repo/ui/components/button";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import { typeOfSite } from "@/lib/work-types";
import { useToast } from "./context";

/** Type of the work to add: the one of the site, until the user picks another one. */
export function useTypeChoice() {
  const { state, library } = useToast();
  const usual = typeOfSite(library, state.siteId);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  return { typeId: picked === undefined ? usual : picked, usual, pick: setPicked };
}

export function TypeChoice({
  choice: { typeId, usual, pick },
}: {
  choice: ReturnType<typeof useTypeChoice>;
}) {
  const hint =
    typeId === null
      ? t("typeNoneChosen")
      : typeId === usual
        ? t("typeUsual")
        : usual !== null && t("typeOnlyHere");
  return <TypeButtons title={t("type")} hint={hint} typeId={typeId} onPick={pick} />;
}

/** The types of the list; a second click on the one chosen leaves none. */
export function TypeButtons({
  title,
  hint,
  typeId,
  onPick,
}: {
  title: string;
  hint: string | false;
  typeId: string | null;
  onPick: (typeId: string | null) => void;
}) {
  const { library } = useToast();
  const id = useId();
  if (library.types.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={id} className="font-medium text-[13px]">
          {title}
        </h3>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </div>
      <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto p-0.5">
        {library.types.map((type) => {
          const on = type.id === typeId;
          return (
            <Button
              key={type.id}
              type="button"
              size="sm"
              variant={on ? "default" : "outline"}
              aria-pressed={on}
              className="h-7 max-w-full px-2.5 font-normal text-xs"
              onClick={() => onPick(on ? null : type.id)}
            >
              <span className="truncate">{type.name}</span>
            </Button>
          );
        })}
      </div>
    </section>
  );
}
