import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { openProps } from "@/entrypoints/toast/open-props";
import { plural, t } from "@/lib/i18n";
import { resumeTarget } from "@/lib/progress";
import type { GroupBy } from "@/lib/storage";
import { openWork } from "./actions";
import { type Section, sectionResume } from "./work-sections";

/** What the cards and the table show at the top of a saga, or of an author. */

export const sectionTitle = ({ title }: Section, by: GroupBy): string =>
  title ?? t(by === "author" ? "optOtherAuthors" : "optNoSaga");

/** Name and number of works, which fold the section. */
export function SectionToggle({
  section,
  by,
  open,
  onToggle,
  className,
}: {
  section: Section;
  by: GroupBy;
  open: boolean;
  onToggle: () => void;
  /** Of the name. */
  className?: string;
}) {
  const { works, total } = section;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const count = String(works.length);
  return (
    <Button
      variant="ghost"
      aria-expanded={open}
      className="max-w-full gap-2 px-1.5 has-[>svg]:px-1.5"
      onClick={onToggle}
    >
      <Chevron aria-hidden="true" />
      <span className={cn("truncate font-semibold", className)}>{sectionTitle(section, by)}</span>{" "}
      <span className="font-normal text-muted-foreground text-xs">
        {works.length < total
          ? t("optWorksFiltered", [count, String(total)])
          : plural(works.length, t("optWorksOne", count), t("optWorksMany", count))}
      </span>
    </Button>
  );
}

/** Goes on with the section; nothing for the works that have no group. */
export function SectionResume({
  section: { title, works },
  variant,
}: {
  section: Section;
  variant: "outline" | "ghost";
}) {
  const next = title === null ? null : sectionResume(works);
  const target = next && resumeTarget(next);
  return (
    next &&
    target && (
      <Button asChild variant={variant} size="sm" className="min-w-0 max-w-1/2">
        <a href={target.url} {...openProps((behind) => void openWork(next.id, behind))}>
          <PlayIcon aria-hidden="true" />
          <span className="truncate">{t("optResume", next.title)}</span>
        </a>
      </Button>
    )
  );
}
