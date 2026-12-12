import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/components/tabs";
import { PlusIcon, SettingsIcon, TicketIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type Browser, browser } from "wxt/browser";
import { ChannelsFooter } from "@/components/ChannelsFooter";
import { FastRefreshPanel } from "@/components/FastRefreshPanel";
import { WatcherCard } from "@/components/WatcherCard";
import { t } from "@/lib/i18n";
import { initialRuntime } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { fastRefresh, runtime, watchers } from "@/lib/storage";
import { locale, originPattern, sortWatchers } from "@/lib/ui";
import { useLanguage } from "@/lib/use-language";
import { useNow } from "@/lib/use-now";
import { useTheme } from "@/lib/use-theme";

export function App() {
  useTheme();
  const language = useLanguage();
  const now = useNow();
  const [list] = useStorageItem(watchers);
  const [states] = useStorageItem(runtime);
  const [fast] = useStorageItem(fastRefresh);
  const fastBusy = fast !== null && fast.status !== "stopped";
  // Until the user picks a tab, open on the fast refresh when it runs or has news.
  const [picked, setView] = useState<string | null>(null);
  const view = picked ?? (fastBusy ? "fast" : "watchers");
  const [tab, setTab] = useState<Browser.tabs.Tab | null>(null);

  useEffect(() => {
    void browser.tabs.query({ active: true, currentWindow: true }).then(([active]) => {
      setTab(active ?? null);
    });
  }, []);

  const pattern = tab?.url ? originPattern(tab.url) : null;
  const alreadyWatched = list.some((watcher) => watcher.tabId === tab?.id);
  const active = list.filter((w) => w.status === "running" || w.status === "blocked").length;

  const watch = () => {
    const tabId = tab?.id;
    const url = tab?.url;
    if (tabId === undefined || !url || !pattern) {
      return;
    }
    // Must be the first call of the click handler: Chrome requires the user gesture.
    void browser.permissions.request({ origins: [pattern] }).then(async (granted) => {
      if (!granted) {
        toast.error(t("permissionDenied"));
        return;
      }
      await messaging.sendMessage("createWatcher", { tabId, url, title: tab?.title ?? "" });
    });
  };

  return (
    <main key={language} className="flex max-h-[600px] min-h-[420px] flex-col">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <TicketIcon className="size-4" aria-hidden="true" />
        </span>
        <h1 className="flex-1 font-semibold text-base">{t("extName")}</h1>
        {active > 0 && (
          <span className="flex items-center gap-1.5 text-success text-xs">
            <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            {t("activeCount", [String(active)])}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("openOptions")}
          onClick={() => browser.runtime.openOptionsPage()}
        >
          <SettingsIcon />
        </Button>
      </header>

      <Tabs value={view} onValueChange={setView} className="flex min-h-0 flex-1 flex-col gap-0">
        <TabsList className="mx-4 mt-3 grid w-auto grid-cols-2">
          <TabsTrigger value="watchers">{t("tabWatchers")}</TabsTrigger>
          <TabsTrigger value="fast">
            {t("tabFast")}
            {fastBusy && (
              <span
                className={
                  fast?.status === "changed"
                    ? "size-2 rounded-full bg-success"
                    : "size-2 rounded-full bg-primary"
                }
                aria-hidden="true"
              />
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="watchers" className="flex min-h-0 flex-1 flex-col">
          <div className="px-4 pt-3">
            <Button className="w-full" disabled={!pattern || alreadyWatched} onClick={watch}>
              <PlusIcon />
              {t("watchThisTab")}
            </Button>
            {tab && !pattern && (
              <p className="mt-1.5 text-muted-foreground text-xs">{t("cannotWatch")}</p>
            )}
            {alreadyWatched && (
              <p className="mt-1.5 text-muted-foreground text-xs">{t("alreadyWatched")}</p>
            )}
          </div>

          <div className="grid flex-1 content-start gap-2.5 overflow-y-auto px-4 py-3">
            {list.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground text-sm">{t("noWatchers")}</p>
            ) : (
              sortWatchers(list).map((watcher) => (
                <WatcherCard
                  key={watcher.id}
                  watcher={watcher}
                  state={states[watcher.id] ?? initialRuntime(now)}
                  now={now}
                  locale={locale()}
                />
              ))
            )}
          </div>
        </TabsContent>
        <TabsContent value="fast" className="overflow-y-auto px-4 py-3">
          <FastRefreshPanel tab={tab} locale={locale()} />
        </TabsContent>
      </Tabs>

      <ChannelsFooter className="border-t px-4 py-2" />
    </main>
  );
}
