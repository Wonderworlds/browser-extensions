import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Form } from "@repo/ui/components/form";
import { Label } from "@repo/ui/components/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/components/tabs";
import { useEffect, useId, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { SiteTagList } from "@/components/SiteTagList";
import { useSiteTags } from "@/components/use-site-tags";
import { WorkPicker } from "@/components/WorkPicker";
import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import { suggestWorks } from "@/lib/match";
import type { Library, PageAnalysis } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { typeName, typeOfSite } from "@/lib/work-types";
import { usePanel } from "../lib/use-panel";
import {
  commandsToAdd,
  formOfPage,
  sameTitle,
  sourceOfPage,
  workFormSchema,
} from "../lib/work-form";
import { ImportView } from "./ImportView";
import { WorkFields } from "./WorkFields";

export function AddView({
  library,
  tab,
  section,
}: {
  library: Library;
  tab: TabState;
  section: "work" | "import";
}) {
  const { go } = usePanel();
  return (
    <Tabs
      value={section}
      onValueChange={(value) => go({ kind: "add", tab: value === "import" ? "import" : "work" })}
      className="min-h-0 flex-1 gap-0"
    >
      <div className="px-4 pt-3.5">
        <TabsList className="w-full">
          <TabsTrigger value="work">{t("addThis")}</TabsTrigger>
          <TabsTrigger value="import">{t("addImport")}</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="work" className="flex min-h-0 flex-col">
        <AddWork library={library} tab={tab} />
      </TabsContent>
      <TabsContent value="import" className="flex min-h-0 flex-col">
        <ImportView library={library} tab={tab} />
      </TabsContent>
    </Tabs>
  );
}

function AddWork({ library, tab }: { library: Library; tab: TabState }) {
  const { actions, framed, go } = usePanel();
  const known = tab.workId === null ? undefined : library.works[tab.workId];
  // The page of a work already followed says nothing about the one to add.
  const page = known ? null : tab.analysis;
  const source = sourceOfPage(library, page, tab.siteId);

  const typeId = typeOfSite(library, tab.siteId);
  const form = useForm({
    resolver: zodResolver(workFormSchema),
    defaultValues: formOfPage(page, typeId),
  });
  useFollowPage(page, typeId, form.reset, form.formState.isDirty);

  const about = page && page.kind !== "other" ? page.url : null;
  const siteTags = useSiteTags(about, () => actions.siteTags(), library.tags);

  const [title, type] = useWatch({ control: form.control, name: ["title", "type"] });
  const same = useMemo(
    () => sameTitle(library, { title, type }, page?.altTitles ?? []),
    [library, title, type, page],
  );
  /** Kept for this work only: null until the user chooses. */
  const [choice, setChoice] = useState<{ workId: string; on: boolean } | null>(null);
  const linked = same !== null && (choice?.workId === same.work.id ? choice.on : same.other);

  const save = form.handleSubmit(async (values) => {
    const { id, commands } = commandsToAdd(values, library, page, tab.siteId, siteTags.labels);
    const link: Command[] =
      same && linked ? [{ type: "linkVersions", id, otherId: same.work.id, newId: id }] : [];
    const undo = await actions.run(...commands, ...link);
    if (undo === null) {
      return;
    }
    go({ kind: "library" });
    if (source) {
      await actions.readPage(); // The page now displays a followed work.
    }
    if (!framed) {
      actions.notify(t("addAdded"), undo);
    }
    await actions.showInPage({ kind: "added", workId: id, undo });
  });

  return (
    <Form {...form}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3.5">
          {known && (
            <div className="flex flex-col items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
              <p>{t("addKnown", [known.title])}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => go({ kind: "work", workId: known.id })}
              >
                {t("addKnownOpen")}
              </Button>
            </div>
          )}
          <WorkFields form={form} tab={tab} sagas={library.sagas} types={library.types} />
          {same && (
            <VersionOf
              title={same.work.title}
              type={typeName(library.types, same.work.typeId)}
              checked={linked}
              onChange={(on) => setChoice({ workId: same.work.id, on })}
            />
          )}
          <SiteTagList choice={siteTags} loading={siteTags.loading} />
          {source && page && Object.keys(library.works).length > 0 && (
            <LinkPage library={library} page={page} />
          )}
        </div>
        <div className="flex shrink-0 gap-2 border-t px-4 py-3">
          <Button type="submit" className="flex-1" disabled={form.formState.isSubmitting}>
            {t("addSave")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => go({ kind: "library" })}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** A work with this title is already followed: the new one can be another version of it. */
function VersionOf({
  title,
  type,
  checked,
  onChange,
}: {
  title: string;
  type: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-muted/60 p-3">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="flex-col items-start gap-1 leading-snug">
        {type ? t("addVersionOfType", [title, type]) : t("addVersionOf", title)}
        <span className="font-normal text-muted-foreground text-xs">{t("versionOtherSame")}</span>
      </Label>
    </div>
  );
}

/** Fills the form again when the page shows another work, unless the user typed something. */
function useFollowPage(
  page: PageAnalysis | null,
  typeId: string | null,
  reset: (values: ReturnType<typeof formOfPage>) => void,
  dirty: boolean,
): void {
  const url = page?.url ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the page changes
  useEffect(() => {
    if (!dirty) {
      reset(formOfPage(page, typeId));
    }
  }, [url]);
}

function LinkPage({ library, page }: { library: Library; page: PageAnalysis }) {
  const { actions, go } = usePanel();
  const id = useId();
  const suggestions = useMemo(
    () => suggestWorks(library, [page.title ?? "", ...page.altTitles]),
    [library, page],
  );
  const link = async (workId: string) => {
    if (await actions.link(workId)) {
      go({ kind: "work", workId });
    }
  };
  return (
    <div className="flex flex-col gap-1.5 border-t pt-3.5">
      <Label htmlFor={id}>{t("addLink")}</Label>
      <WorkPicker
        id={id}
        library={library}
        suggestions={suggestions}
        onPick={(work) => void link(work.id)}
      />
    </div>
  );
}
