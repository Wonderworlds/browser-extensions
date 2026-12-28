import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { cn } from "@repo/ui/lib/utils";
import { CircleCheckIcon, SearchIcon } from "lucide-react";
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTagChoice } from "@/components/use-site-tags";
import { WorkCover } from "@/components/WorkCover";
import { STATE_KEYS } from "@/components/work-text";
import { originOf, siteOfOrigin } from "@/lib/engine/origins";
import { plural, t } from "@/lib/i18n";
import { type Library, type Site, WORK_STATES, workStateSchema } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { keptTags } from "@/lib/tag-match";
import {
  buildReview,
  hasOwnStates,
  type ImportList,
  importedLibrary,
  mergeLists,
  OWN,
  type ReviewItem,
  reviewNote,
  SKIP,
} from "../lib/import-review";
import { readDraft, writeDraft } from "../lib/session";
import { usePanel } from "../lib/use-panel";
import { useTagScan, worksToTag } from "../lib/use-tag-scan";
import { ImportTags } from "./ImportTags";

type Step =
  | { kind: "scan" }
  | { kind: "review" }
  | { kind: "tags" }
  | { kind: "done"; added: number; updated: number; undo: string | null };

const counted = (count: number, one: Parameters<typeof t>[0], other: Parameters<typeof t>[0]) =>
  plural(count, t(one, [String(count)]), t(other, [String(count)]));

export function ImportView({ library, tab }: { library: Library; tab: TabState }) {
  const { actions } = usePanel();
  const [step, setStep] = useState<Step>({ kind: "scan" });
  const [lists, setLists] = useState<ImportList[]>(() => readDraft()?.lists ?? []);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const { scan, scanning, message, forget } = useScan(tab, library.sites, lists, setLists);
  useEffect(() => writeDraft(lists), [lists]);

  // Not recomputed once done: the library then contains the imported works.
  const review = useMemo(
    () => (step.kind === "review" || step.kind === "tags" ? buildReview(library, lists) : []),
    [step.kind, library, lists],
  );
  const [wantTags, setWantTags] = useState(true);
  const { scan: tagScan, start, stop } = useTagScan(actions.siteTags);
  const siteLabels = useMemo(() => [...tagScan.labels.values()].flat(), [tagScan.labels]);
  const tagChoice = useTagChoice(siteLabels, library.tags);
  const chosen = review.filter((item) => !skipped.has(item.id));
  const found = lists.reduce((sum, list) => sum + list.works.length, 0);
  const kept = lists
    .filter((list) => list.destination !== SKIP)
    .reduce((sum, list) => sum + list.works.length, 0);

  const toggle = useCallback((id: string) => {
    setSkipped((old) => {
      const next = new Set(old);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }, []);

  const run = async () => {
    const undo = await actions.run({
      type: "importLibrary",
      mode: "merge",
      library: importedLibrary(chosen, Date.now(), (item) =>
        step.kind === "tags"
          ? keptTags(tagScan.labels.get(item.id) ?? [], tagChoice.found, tagChoice.picked)
          : [],
      ),
    });
    if (undo) {
      const updated = chosen.filter((item) => item.existing).length;
      forget();
      setSkipped(new Set());
      setStep({ kind: "done", added: chosen.length - updated, updated, undo });
    }
  };

  if (step.kind === "done") {
    return (
      <ImportDone
        step={step}
        onUndo={async (undo) => {
          if (await actions.undo(undo)) {
            actions.notify(t("importUndone"));
            setStep({ kind: "scan" });
          }
        }}
        onRestart={() => setStep({ kind: "scan" })}
      />
    );
  }

  if (step.kind === "tags") {
    return (
      <Layout
        title={t("importTags")}
        footer={
          <>
            <Button className="flex-1" disabled={tagScan.running} onClick={() => void run()}>
              {counted(chosen.length, "importRunOne", "importRunOther")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                stop();
                setStep({ kind: "review" });
              }}
            >
              {t("back")}
            </Button>
          </>
        }
      >
        <ImportTags scan={tagScan} choice={tagChoice} onStop={stop} />
      </Layout>
    );
  }

  if (step.kind === "review") {
    const toTag = wantTags ? worksToTag(chosen, tab.analysis?.origin) : [];
    const next = () => {
      if (toTag.length === 0) {
        void run();
        return;
      }
      setStep({ kind: "tags" });
      void start(toTag);
    };
    return (
      <Layout
        title={t("importReview")}
        footer={
          <>
            <Button className="flex-1" disabled={chosen.length === 0} onClick={next}>
              {chosen.length === 0
                ? t("importRunNone")
                : toTag.length > 0
                  ? t("importTagsNext")
                  : counted(chosen.length, "importRunOne", "importRunOther")}
            </Button>
            <Button variant="ghost" onClick={() => setStep({ kind: "scan" })}>
              {t("back")}
            </Button>
          </>
        }
      >
        {/* biome-ignore lint/a11y/noLabelWithoutControl: Checkbox renders a button, which a label names */}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-muted/60 p-3">
          <Checkbox checked={wantTags} onCheckedChange={(on) => setWantTags(on === true)} />
          <span className="flex flex-col gap-1 text-sm">
            {t("importTagsWant")}
            <span className="text-muted-foreground text-xs">{t("importTagsHow")}</span>
          </span>
        </label>
        <ul>
          {review.map((item) => (
            <ReviewRow
              key={item.id}
              item={item}
              checked={!skipped.has(item.id)}
              onToggle={toggle}
            />
          ))}
        </ul>
      </Layout>
    );
  }

  if (lists.length === 0) {
    return (
      <Layout title={t("importTitle")}>
        <p className="text-muted-foreground text-sm">{t("importHelp")}</p>
        <Button disabled={scanning} onClick={() => void scan()}>
          <SearchIcon />
          {t(scanning ? "importScanning" : "importScan")}
        </Button>
        <Status text={message} />
        <div className="flex flex-col gap-2 border-t pt-3.5">
          <h3 className="font-semibold text-sm">{t("importFileTitle")}</h3>
          <Button variant="outline" onClick={() => void actions.options("settings")}>
            {t("importFileOpen")}
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout
      title={counted(found, "importFoundOne", "importFoundOther")}
      footer={
        <>
          <Button
            className="flex-1"
            disabled={kept === 0}
            onClick={() => setStep({ kind: "review" })}
          >
            {kept === 0 ? t("importRunNone") : counted(kept, "importCheckOne", "importCheckOther")}
          </Button>
          <Button variant="ghost" onClick={forget}>
            {t("importRestart")}
          </Button>
        </>
      }
    >
      <p className="text-muted-foreground text-sm">{t("importMore")}</p>
      <Button variant="outline" disabled={scanning} onClick={() => void scan()}>
        <SearchIcon />
        {t(scanning ? "importScanning" : "importScanAgain")}
      </Button>
      <Status text={message} />
      <ul>
        {lists.map((list) => (
          <ListRow
            key={`${list.siteId} ${list.name}`}
            list={list}
            onChange={(destination) =>
              setLists(lists.map((item) => (item === list ? { ...item, destination } : item)))
            }
          />
        ))}
      </ul>
    </Layout>
  );
}

/** Analyses the page on request, then again by itself when the user opens another tab of it. */
function useScan(
  tab: TabState,
  sites: readonly Site[],
  lists: readonly ImportList[],
  setLists: (update: (lists: ImportList[]) => ImportList[]) => void,
) {
  const { actions } = usePanel();
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState("");
  const round = useRef(0);

  const scan = useCallback(async () => {
    const asked = round.current;
    setScanning(true);
    const scanned = await actions.scan();
    setScanning(false);
    if (asked !== round.current) {
      return;
    }
    const work = scanned?.flatMap((list) => list.works)[0];
    if (scanned && !work) {
      setMessage(t("importNothing"));
      return;
    }
    // From the address of the works: the state of the tab may not know its site yet.
    const site = siteOfOrigin(sites, originOf(work?.url) ?? "");
    if (!scanned || !site?.enabled) {
      setMessage(t("importUnreadable"));
      return;
    }
    setMessage("");
    setLists((known) => mergeLists(known, scanned, site.id));
  }, [actions, sites, setLists]);

  /** Empties the lists; the answer of a scan still running is ignored, or it would fill them. */
  const forget = useCallback(() => {
    round.current += 1;
    setLists(() => []);
  }, [setLists]);

  const url = tab.analysis?.url;
  const scannedUrl = useRef(url);
  const started = lists.length > 0;
  useEffect(() => {
    if (url === undefined || url === scannedUrl.current) {
      return;
    }
    scannedUrl.current = url;
    if (started) {
      void scan();
    }
  }, [url, started, scan]);

  return { scan, scanning, message, forget };
}

function Layout({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3.5">
        <h2 className="font-semibold text-lg">{title}</h2>
        {children}
      </div>
      {footer && <div className="flex shrink-0 flex-wrap gap-2 border-t px-4 py-3">{footer}</div>}
    </>
  );
}

function Status({ text }: { text: string }) {
  return (
    <p role="status" className="text-sm text-warning empty:hidden">
      {text}
    </p>
  );
}

function ListRow({
  list,
  onChange,
}: {
  list: ImportList;
  onChange: (destination: ImportList["destination"]) => void;
}) {
  const name = list.name || t("importListUnnamed");
  return (
    <li className="flex items-center gap-2.5 border-b py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-sm">{name}</p>
        <p className="text-muted-foreground text-xs">
          {counted(list.works.length, "importFoundOne", "importFoundOther")}
        </p>
      </div>
      <Select
        value={list.destination}
        onValueChange={(value) =>
          onChange(value === SKIP || value === OWN ? value : workStateSchema.parse(value))
        }
      >
        <SelectTrigger
          size="sm"
          className="w-38 shrink-0"
          aria-label={t("importDestination", [name])}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {hasOwnStates(list) && <SelectItem value={OWN}>{t("importOwnState")}</SelectItem>}
          {WORK_STATES.map((state) => (
            <SelectItem key={state} value={state}>
              {t(STATE_KEYS[state])}
            </SelectItem>
          ))}
          <SelectItem value={SKIP}>{t("importSkip")}</SelectItem>
        </SelectContent>
      </Select>
    </li>
  );
}

const ReviewRow = memo(function ReviewRow({
  item,
  checked,
  onToggle,
}: {
  item: ReviewItem;
  checked: boolean;
  onToggle: (id: string) => void;
}) {
  const { text, attention } = reviewNote(item);
  const title = item.existing?.title ?? item.scanned.title;
  const authors = (item.existing?.authors ?? item.scanned.authors).join(", ");
  return (
    <li className="border-b [contain-intrinsic-size:auto_58px] [content-visibility:auto]">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: Checkbox renders a button, which a label names */}
      <label className="flex cursor-pointer items-center gap-2.5 py-2 pl-1">
        <Checkbox checked={checked} onCheckedChange={() => onToggle(item.id)} />
        <WorkCover
          title={title}
          cover={item.existing?.cover ?? item.scanned.cover}
          className="h-10 w-7"
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 font-semibold text-[13px]">{title}</span>
          {authors && <span className="truncate text-muted-foreground text-xs">{authors}</span>}
          <span className={cn("text-xs", attention ? "text-warning" : "text-muted-foreground")}>
            {text}
          </span>
        </span>
      </label>
    </li>
  );
});

function ImportDone({
  step,
  onUndo,
  onRestart,
}: {
  step: Extract<Step, { kind: "done" }>;
  onUndo: (undo: string) => Promise<void>;
  onRestart: () => void;
}) {
  const { added, updated, undo } = step;
  const parts = [
    added > 0 && counted(added, "importAddedOne", "importAddedOther"),
    updated > 0 && counted(updated, "importUpdatedOne", "importUpdatedOther"),
  ];
  return (
    <Layout title={t("importDone")}>
      <p role="status" className="flex items-center gap-2 text-sm">
        <CircleCheckIcon className="size-4 shrink-0 text-success" />
        {parts.filter(Boolean).join(", ")}
      </p>
      {undo && (
        <Button variant="outline" onClick={() => void onUndo(undo)}>
          {t("importUndo")}
        </Button>
      )}
      <Button variant="ghost" onClick={onRestart}>
        {t("importRestart")}
      </Button>
    </Layout>
  );
}
