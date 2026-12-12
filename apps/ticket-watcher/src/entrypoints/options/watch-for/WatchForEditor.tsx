import { Button } from "@repo/ui/components/button";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Tabs, TabsList, TabsTrigger } from "@repo/ui/components/tabs";
import { useId } from "react";
import { t } from "@/lib/i18n";
import { conditionLabel, sourceLabel } from "@/lib/labels";
import {
  EASY_PAGE_KINDS,
  type EditorMode,
  EXPERT_PAGE_KINDS,
  type PageConditionKind,
  type Watcher,
  type WatchSource,
} from "@/lib/model";
import {
  chooseEasy,
  draftToSpec,
  type EasyChoice,
  easyChoice,
  type WatcherDraft,
} from "@/lib/watcher-draft";
import { PageFields } from "./PageFields";
import { RequestEditor } from "./RequestEditor";
import { TestPanel } from "./TestPanel";

const SOURCES: readonly WatchSource[] = ["site", "page", "request"];
const EASY_CHOICES: readonly EasyChoice[] = ["site", ...EASY_PAGE_KINDS];

/** "What to wait for": an easy sentence to complete, or every option in expert mode. */
export function WatchForEditor({
  watcher,
  draft,
  onChange,
}: {
  watcher: Watcher;
  draft: WatcherDraft;
  onChange: (draft: WatcherDraft) => void;
}) {
  const ids = useId();
  const choice = easyChoice(draft);

  return (
    <section
      className="grid grid-cols-1 gap-4 rounded-md border p-4"
      aria-labelledby={`${ids}-title`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${ids}-title`} className="font-medium">
          {t("section_watchFor")}
        </h3>
        <Tabs
          value={draft.editorMode}
          onValueChange={(value) => onChange({ ...draft, editorMode: value as EditorMode })}
        >
          <TabsList>
            <TabsTrigger value="easy">{t("editor_easy")}</TabsTrigger>
            <TabsTrigger value="expert">{t("editor_expert")}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {draft.editorMode === "easy" ? (
        choice === null ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 p-3 text-sm">
            <span>{t("easyAdvanced")}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange({ ...draft, editorMode: "expert" })}
            >
              {t("openExpert")}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-easy`}>{t("easy_when")}</Label>
              <Select
                value={choice}
                onValueChange={(value: EasyChoice) => onChange(chooseEasy(draft, value))}
              >
                <SelectTrigger id={`${ids}-easy`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EASY_CHOICES.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {conditionLabel(kind)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {choice !== "site" && (
              <PageFields
                page={draft.page}
                expert={false}
                onChange={(page) => onChange({ ...draft, page })}
              />
            )}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-source`}>{t("field_source")}</Label>
            <Select
              value={draft.source}
              onValueChange={(source: WatchSource) => onChange({ ...draft, source })}
            >
              <SelectTrigger id={`${ids}-source`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SOURCES.map((source) => (
                  <SelectItem key={source} value={source}>
                    {sourceLabel(source)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {draft.source === "page" && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor={`${ids}-kind`}>{t("easy_when")}</Label>
                <Select
                  value={draft.page.kind}
                  onValueChange={(kind: PageConditionKind) =>
                    onChange({ ...draft, page: { ...draft.page, kind } })
                  }
                >
                  <SelectTrigger id={`${ids}-kind`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPERT_PAGE_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {conditionLabel(kind)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <PageFields
                page={draft.page}
                expert
                onChange={(page) => onChange({ ...draft, page })}
              />
            </>
          )}
          {draft.source === "request" && (
            <RequestEditor
              watcherId={watcher.id}
              pageUrl={watcher.url}
              request={draft.request}
              onChange={(request) => onChange({ ...draft, request })}
            />
          )}
        </div>
      )}

      <TestPanel watcherId={watcher.id} spec={() => draftToSpec(draft)} />
    </section>
  );
}
