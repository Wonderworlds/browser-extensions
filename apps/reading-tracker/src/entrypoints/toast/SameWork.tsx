import { Button } from "@repo/ui/components/button";
import { RadioGroup } from "@repo/ui/components/radio-group";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { maxRead } from "@/lib/progress";
import { hasOtherType } from "@/lib/versions";
import { typeName } from "@/lib/work-types";
import { useToast } from "./context";
import { LinkToWork, PreviousRead } from "./fields";
import { follow, followText, ignore, OfferedTags, useToastTags } from "./NewWork";
import { ToastButton, ToastCard, ToastCover } from "./ToastCard";
import { TypeChoice, useTypeChoice } from "./TypeChoice";
import type { ToastProps } from "./types";
import { Choice, linkTo } from "./WorkToasts";

type Relation = "version" | "same" | "other";

/** "You already follow "Iron Mist" as Manga, chapter 10 of 42". */
function knownText(work: Work, type: string | null): string {
  const read = maxRead(work);
  const progress =
    read === 0
      ? t("stateTodo")
      : work.total === null
        ? t("toastNumber", String(read))
        : t("toastKnownTotal", [String(read), String(work.total)]);
  return type
    ? t("toastKnownType", [work.title, type, progress])
    : t("toastKnown", [work.title, progress]);
}

/** The page has the title of a work of the list: the same one, another version, or another work. */
export function SameWork({ toast }: ToastProps<"sameWork">) {
  const { library, state, run } = useToast();
  const id = useId();
  const tags = useToastTags();
  const type = useTypeChoice();
  const [linking, setLinking] = useState(false);
  const [previous, setPrevious] = useState(true);
  /** Until the user chooses, and again when the type changes: what the types suggest. */
  const [picked, setPicked] = useState<{ typeId: string | null; relation: Relation } | null>(null);
  const work = library.works[toast.workId];
  if (!work) {
    return null;
  }
  const { analysis } = state;
  const title = analysis?.title?.trim() || work.title;
  const chapter = analysis?.chapter ?? null;
  const total = analysis?.total ?? null;
  const cover = analysis?.cover ?? null;
  const picture = <ToastCover title={title} cover={cover} />;
  if (linking) {
    return <LinkToWork picture={picture} onBack={() => setLinking(false)} />;
  }

  const differs = hasOtherType(library, work, type.typeId);
  const relation = picked?.typeId === type.typeId ? picked.relation : differs ? "version" : "same";
  const chosenType = typeName(library.types, type.typeId);
  const version = {
    value: "version",
    title: t("versionOther"),
    text: differs && chosenType ? t("versionOtherIn", chosenType) : t("versionOtherSame"),
  };
  const same = { value: "same", title: t("versionSame"), text: t("versionSameText") };
  const other = { value: "other", title: t("versionNone"), text: t("versionNoneText") };
  const save = () =>
    relation === "same"
      ? linkTo(work.id)
      : follow(
          { title, chapter, total, cover },
          previous,
          false,
          tags.labels,
          type.typeId,
          relation === "version" ? work.id : undefined,
        );
  return (
    <ToastCard
      picture={picture}
      title={title}
      text={followText(chapter, total)}
      actions={
        <>
          <ToastButton onClick={() => run(save)}>
            {t(relation === "same" ? "toastAddSite" : "toastFollow")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(ignore)}>
            {t("toastIgnore")}
          </ToastButton>
        </>
      }
    >
      <TypeChoice choice={type} />
      <div className="flex flex-col gap-2">
        <p id={id} className="font-medium text-[13px]">
          {knownText(work, typeName(library.types, work.typeId))}
        </p>
        <RadioGroup
          aria-labelledby={id}
          value={relation}
          onValueChange={(value) => setPicked({ typeId: type.typeId, relation: value as Relation })}
          className="gap-1.5"
        >
          {(differs ? [version, same, other] : [same, version, other]).map((option) => (
            <Choice key={option.value} {...option} />
          ))}
        </RadioGroup>
      </div>
      {relation !== "same" && (
        <>
          <PreviousRead chapter={chapter} checked={previous} onChange={setPrevious} />
          <OfferedTags tags={tags} />
        </>
      )}
      <Button
        type="button"
        variant="link"
        className="h-auto justify-start whitespace-normal p-0 text-left text-[13px] underline"
        onClick={() => setLinking(true)}
      >
        {t("toastOther")}
      </Button>
    </ToastCard>
  );
}
