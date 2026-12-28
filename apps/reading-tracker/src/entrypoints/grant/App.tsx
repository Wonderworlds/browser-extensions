import { Button } from "@repo/ui/components/button";
import { GlobeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { hostOf, originPattern } from "@/lib/engine/origins";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import { useTheme } from "@/lib/use-theme";
import { type GrantParams, readParams } from "./params";

function Grant({ origin, tab, site, type }: GrantParams) {
  const [failed, setFailed] = useState(false);
  const host = hostOf(origin);

  const answer = async (request: Promise<boolean>) => {
    setFailed(false);
    try {
      const granted = await request;
      const target = {
        ...(tab === undefined ? {} : { tabId: tab }),
        ...(site === undefined ? {} : { siteId: site }),
        ...(type === undefined ? {} : { typeId: type }),
      };
      await messaging.sendMessage("site.granted", { ...target, origin, granted });
      window.close();
    } catch {
      setFailed(true);
    }
  };
  // The browser only accepts the request directly in the click: nothing is awaited before.
  const allow = () =>
    void answer(browser.permissions.request({ origins: [originPattern(origin)] }));

  return (
    <>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <GlobeIcon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-base font-semibold">{t("grantTitle", host)}</h1>
          <p className="text-sm text-muted-foreground">{t("grantText")}</p>
        </div>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("grantFailed")}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => void answer(Promise.resolve(false))}>
          {t("grantRefuse")}
        </Button>
        <Button onClick={allow}>{t("grantAllow")}</Button>
      </div>
    </>
  );
}

export function App() {
  useTheme();
  const params = readParams(location.search);
  useEffect(() => {
    document.title = t("extName");
  }, []);
  return (
    <main className="flex min-h-screen flex-col justify-center gap-5 bg-background p-6 text-foreground">
      {params ? (
        <Grant {...params} />
      ) : (
        <p role="alert" className="text-sm">
          {t("grantInvalid")}
        </p>
      )}
    </main>
  );
}
