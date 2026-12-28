import { Button } from "@repo/ui/components/button";
import { ArrowLeftIcon, BookOpenIcon, GlobeIcon, type LucideIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { hostOf } from "@/lib/engine/origins";
import { followQuestion } from "@/lib/engine/questions";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { siteNamesOf } from "../lib/panel-list";
import { type OpenSite, useOpenSite } from "../lib/use-open-site";
import { usePanel } from "../lib/use-panel";
import { OpenButton } from "./OpenButton";

/** Panel displayed in the page: known from the tab. The toast may already be asking. */
function siteAround({ analysis, siteId, toast }: TabState): OpenSite {
  return analysis && siteId === null && toast === null
    ? { kind: "new", origin: analysis.origin }
    : { kind: "none" };
}

/** Title of the unknown work displayed by the page, when it can be followed. */
function unknownWorkTitle(library: Library, tab: TabState): string | null {
  const { analysis, siteId } = tab;
  if (!analysis?.title || !analysis.key || analysis.kind === "other" || tab.workId || !siteId) {
    return null;
  }
  const refused = library.ignored.some(
    (item) => item.siteId === siteId && item.key === analysis.key,
  );
  return refused || analysis.missing ? null : analysis.title;
}

/** What the open page asks for: one line, the most useful one, or nothing. */
export function PageLine({ library, tab }: { library: Library; tab: TabState }) {
  const { actions, framed, tabId } = usePanel();
  const [beside, refresh] = useOpenSite(framed ? null : tabId, library.sites);
  const site = framed ? siteAround(tab) : beside;
  const work = tab.workId === null ? undefined : library.works[tab.workId];
  const unknown = unknownWorkTitle(library, tab);
  if (work && tab.analysis?.missing) {
    return <MissingLine work={work} library={library} siteId={tab.siteId} url={tab.analysis.url} />;
  }
  if (site.kind !== "none") {
    return <SiteLine site={site} refresh={refresh} />;
  }
  if (unknown !== null && tab.analysis) {
    const question = followQuestion(library, tab.analysis, tab.siteId);
    return (
      <Line Icon={BookOpenIcon} text={unknown}>
        <Button size="sm" onClick={() => void actions.showInPage(question)}>
          {t("panelFollow")}
        </Button>
      </Line>
    );
  }
  return tab.back && <BackLine back={tab.back} />;
}

/** The site does not have this chapter: the work may be read on another one. */
function MissingLine({
  work,
  library,
  siteId,
  url,
}: {
  work: Work;
  library: Library;
  siteId: string | null;
  url: string;
}) {
  const names = siteNamesOf(library);
  const other = work.sources.find((source) => source.siteId !== siteId && names.has(source.siteId));
  const target = other?.siteId ?? siteId;
  const here = names.get(siteId ?? "") ?? new URL(url).host;
  return (
    <Line Icon={GlobeIcon} text={t("panelMissing", [here])} role="status">
      <OpenButton workId={work.id} {...(target === null ? {} : { siteId: target })} size="sm">
        {other ? t("panelMissingOpen", [names.get(other.siteId) ?? ""]) : t("panelRetry")}
      </OpenButton>
    </Line>
  );
}

function SiteLine({
  site,
  refresh,
}: {
  site: Exclude<OpenSite, { kind: "none" }>;
  refresh: () => void;
}) {
  const { actions } = usePanel();
  const [busy, setBusy] = useState(false);
  const isNew = site.kind === "new";
  // The browser's prompt must be asked directly in the click: nothing is awaited before.
  const press = async () => {
    setBusy(true);
    await (isNew ? actions.followSite(site.origin) : actions.allowAddresses());
    setBusy(false);
    refresh();
  };
  return (
    <Line Icon={GlobeIcon} text={isNew ? hostOf(site.origin) : t("panelSiteHidden")}>
      <Button size="sm" disabled={busy} onClick={() => void press()}>
        {t(isNew ? "panelSiteFollow" : "panelSiteAllow")}
      </Button>
    </Line>
  );
}

function BackLine({ back }: { back: NonNullable<TabState["back"]> }) {
  const { actions } = usePanel();
  return (
    <div className="flex shrink-0 items-center gap-1 border-b pr-3">
      <button
        type="button"
        onClick={() => void actions.back()}
        className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 pl-4 text-left font-medium text-[13px] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <ArrowLeftIcon className="size-3.5 shrink-0" />
        <span className="truncate">{t("panelBackTo", [back.title || new URL(back.url).host])}</span>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("panelBackHide")}
        title={t("panelBackHide")}
        onClick={() => void actions.stay()}
      >
        <XIcon />
      </Button>
    </div>
  );
}

function Line({
  Icon,
  text,
  role,
  children,
}: {
  Icon: LucideIcon;
  text: string;
  role?: "status";
  children: ReactNode;
}) {
  return (
    <section
      aria-label={t("panelSiteTitle")}
      className="flex min-h-12 shrink-0 items-center gap-2.5 border-b px-4 py-1.5"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <p role={role} title={text} className="line-clamp-3 min-w-0 flex-1 break-words text-[13px]">
        {text}
      </p>
      {children}
    </section>
  );
}
