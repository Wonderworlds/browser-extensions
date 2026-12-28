import { CheckIcon, CrosshairIcon, GlobeIcon, LinkIcon, LockIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { siteOfOrigin } from "@/lib/engine/origins";
import { t } from "@/lib/i18n";
import { askPermission, canAskPermission } from "@/lib/permission";
import { messaging } from "@/lib/protocol";
import { knownType } from "@/lib/work-types";
import { closeToast, pickInPage, useToast } from "./context";
import { hostOf } from "./facts";
import { ToastButton, ToastCard, ToastIcon } from "./ToastCard";
import { TypeButtons } from "./TypeChoice";
import type { ToastProps } from "./types";

/** Asks the browser for the site, then follows it. Called directly in the click. */
async function allowSite(origin: string, typeId: string | null): Promise<undefined> {
  if (canAskPermission()) {
    const granted = await askPermission([origin]);
    await messaging.sendMessage("site.granted", { origin, granted, typeId });
  } else {
    await messaging.sendMessage("site.askPermission", { origin, typeId });
  }
}

export function AskSite({ toast }: ToastProps<"askSite">) {
  const { run, close, library } = useToast();
  // Followed before, then paused: it has its type already.
  const known = siteOfOrigin(library.sites, toast.origin);
  const [typeId, setTypeId] = useState(knownType(library.types, known?.typeId ?? null));
  return (
    <ToastCard
      picture={<ToastIcon icon={GlobeIcon} />}
      title={t("toastAskSite", hostOf(toast.origin))}
      text={t("toastAskSiteText")}
      actions={
        <>
          <ToastButton onClick={() => run(() => allowSite(toast.origin, typeId))}>
            {t("toastAdd")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={close}>
            {t("toastNotNow")}
          </ToastButton>
        </>
      }
    >
      <TypeButtons
        title={t("toastSiteType")}
        hint={t("toastSiteTypeHint")}
        typeId={typeId}
        onPick={setTypeId}
      />
    </ToastCard>
  );
}

export function SiteDenied({ toast }: ToastProps<"siteDenied">) {
  const { run } = useToast();
  return (
    <ToastCard
      picture={<ToastIcon icon={LockIcon} tone="warning" />}
      title={t("toastDenied")}
      text={t("toastDeniedText", hostOf(toast.origin))}
      actions={
        <ToastButton
          variant="outline"
          onClick={() => run(() => allowSite(toast.origin, toast.typeId ?? null))}
        >
          {t("toastRetry")}
        </ToastButton>
      }
    />
  );
}

export function SiteAdded({ toast }: ToastProps<"siteAdded">) {
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={t("toastSiteAdded", toast.host)}
      text={t("toastSiteAddedText")}
    />
  );
}

export function SiteMoved({ toast }: ToastProps<"siteMoved">) {
  const { run } = useToast();
  const { origin, siteId } = toast;
  const link = async (): Promise<string | undefined> => {
    if (canAskPermission()) {
      if (!(await askPermission([origin]))) {
        return t("toastDeniedText", hostOf(origin));
      }
      await messaging.sendMessage("site.moved", { origin, siteId });
    } else {
      await messaging.sendMessage("site.askPermission", { origin, siteId });
    }
    return undefined;
  };
  const askAsNew = async (): Promise<undefined> => {
    await messaging.sendMessage("toast.show", { toast: { kind: "askSite", origin } });
  };
  return (
    <ToastCard
      picture={<ToastIcon icon={LinkIcon} tone="warning" />}
      title={t("toastMoved", toast.siteName)}
      text={t("toastMovedText", hostOf(origin))}
      actions={
        <>
          <ToastButton onClick={() => run(link)}>{t("toastMovedLink")}</ToastButton>
          <ToastButton variant="ghost" onClick={() => run(askAsNew)}>
            {t("toastMovedOther")}
          </ToastButton>
        </>
      }
    />
  );
}

export function NoZone({ toast }: ToastProps<"noZone">) {
  const { run, state } = useToast();
  const saved = useRef<number | null>(null);
  const pickedAt = state.picked?.target === "zone" ? state.picked.at : null;

  useEffect(() => {
    if (pickedAt !== null && saved.current !== pickedAt) {
      saved.current = pickedAt;
      run(async () => {
        await messaging.sendMessage("page.savePick", {});
        return t("toastFailed"); // Only seen when the area still is not recognised.
      });
    }
  }, [pickedAt, run]);

  const countChapters = async (): Promise<undefined> => {
    await messaging.sendMessage("library.run", {
      type: "editSite",
      id: toast.siteId,
      patch: { measure: "chapter" },
    });
    return closeToast();
  };
  return (
    <ToastCard
      picture={<ToastIcon icon={CrosshairIcon} tone="warning" />}
      title={t("toastNoZone")}
      text={t("toastNoZoneText")}
      actions={
        <>
          <ToastButton onClick={() => run(() => pickInPage("zone"))}>
            {t("toastShowZone")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(countChapters)}>
            {t("toastCountChapters")}
          </ToastButton>
        </>
      }
    />
  );
}
