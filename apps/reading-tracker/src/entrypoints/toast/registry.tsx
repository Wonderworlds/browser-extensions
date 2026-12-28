import type { ComponentType } from "react";
import type { Toast, ToastKind } from "@/lib/tab-state";
import { NewWork, UnknownTitle } from "./NewWork";
import { CaughtUp } from "./RateToasts";
import { Finished, Jump, Missing, NextByButton, Resumed, UnknownChapter } from "./ReadingToasts";
import { SameWork } from "./SameWork";
import { AskSite, NoZone, SiteAdded, SiteDenied, SiteMoved } from "./SiteToasts";
import type { ToastProps } from "./types";
import {
  Added,
  AutoLinked,
  IgnoredWork,
  Linked,
  Numbering,
  Removed,
  SeveralWorks,
} from "./WorkToasts";

type Registry = { [K in ToastKind]: ComponentType<ToastProps<K>> };

const registry: Registry = {
  askSite: AskSite,
  siteDenied: SiteDenied,
  siteAdded: SiteAdded,
  siteMoved: SiteMoved,
  noZone: NoZone,
  newWork: NewWork,
  unknownTitle: UnknownTitle,
  added: Added,
  ignored: IgnoredWork,
  sameWork: SameWork,
  severalWorks: SeveralWorks,
  autoLinked: AutoLinked,
  linked: Linked,
  numbering: Numbering,
  unknownChapter: UnknownChapter,
  jump: Jump,
  finished: Finished,
  caughtUp: CaughtUp,
  resumed: Resumed,
  nextByButton: NextByButton,
  missing: Missing,
  removed: Removed,
};

export function ToastContent({ toast }: { toast: Toast }) {
  // The registry pairs each kind with its component: TypeScript cannot follow it through the lookup.
  const Content = registry[toast.kind] as ComponentType<{ toast: Toast }>;
  return <Content toast={toast} />;
}
