import { Label } from "@repo/ui/components/label";
import { Switch } from "@repo/ui/components/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/components/tabs";
import { useId } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WorkCover } from "@/components/WorkCover";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { knownType } from "@/lib/work-types";
import { usePanel } from "../lib/use-panel";
import { WorkInfo } from "./WorkInfo";
import { WorkReading } from "./WorkReading";

const TAB = "h-11 rounded-none border-0 text-muted-foreground after:bottom-[-1px]!";
const CONTENT =
  "relative min-h-0 overflow-y-auto px-4 pt-4 pb-6 [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]";

/**
 * Everything about one work: what changes while reading, and what describes it. Use the id of the
 * work as `key`: fields keep what is typed.
 */
export function WorkSheet({ work, library, tab }: { work: Work; library: Library; tab: TabState }) {
  const { actions } = usePanel();
  const live = tab.workId === work.id;
  const type = library.types.find(({ id }) => id === knownType(library.types, work.typeId));
  const line = [work.authors?.join(", "), type?.name].filter(Boolean).join(" · ");
  return (
    <>
      <div className="flex shrink-0 items-center gap-3.5 px-4 pt-4 pb-2">
        <WorkCover title={work.title} cover={work.cover} className="h-24 w-17 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {live && <p className="text-rating text-xs">{t("panelNow")}</p>}
          <h1 className="line-clamp-3 break-words font-semibold text-[17px] leading-tight">
            {work.title}
          </h1>
          {line && <p className="line-clamp-2 text-muted-foreground text-xs">{line}</p>}
        </div>
        <div className="self-start">
          <FavoriteButton
            work={work}
            onChange={(favorite) =>
              void actions.run({ type: "editWork", id: work.id, patch: { favorite } })
            }
          />
        </div>
      </div>
      {live && tab.peek && <PeekSwitch chapter={tab.chapter} />}
      <Tabs defaultValue="reading" className="min-h-0 flex-1 gap-0">
        <TabsList variant="line" className="h-11! w-full shrink-0 rounded-none border-b p-0">
          <TabsTrigger value="reading" className={TAB}>
            {t("sheetTabReading")}
          </TabsTrigger>
          <TabsTrigger value="info" className={TAB}>
            {t("sheetTabInfo")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="reading" className={CONTENT}>
          <WorkReading work={work} tab={tab} live={live} />
        </TabsContent>
        <TabsContent value="info" className={CONTENT}>
          <WorkInfo work={work} library={library} tab={tab} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function PeekSwitch({ chapter }: { chapter: number | null }) {
  const { actions } = usePanel();
  const id = useId();
  return (
    <div className="mx-4 mb-2 flex shrink-0 flex-col gap-2 rounded-lg bg-muted/60 p-3">
      {chapter !== null && <p className="text-sm">{t("sheetPeek", [String(chapter)])}</p>}
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{t("sheetPeekCount")}</Label>
        <Switch id={id} checked={false} onCheckedChange={(count) => void actions.setPeek(!count)} />
      </div>
    </div>
  );
}
