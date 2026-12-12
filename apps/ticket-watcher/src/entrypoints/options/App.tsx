import { useStorageItem } from "@repo/extension-kit/react";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/components/card";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/components/tabs";
import type { ThemePreference } from "@repo/ui/lib/theme";
import { TicketIcon } from "lucide-react";
import { useState } from "react";
import { ChannelsFooter } from "@/components/ChannelsFooter";
import { t } from "@/lib/i18n";
import type { LanguagePreference, Watcher } from "@/lib/model";
import { channels, settings, watchers } from "@/lib/storage";
import { sortWatchers } from "@/lib/ui";
import { useLanguage } from "@/lib/use-language";
import { useTheme } from "@/lib/use-theme";
import { ChannelsForm } from "./ChannelsForm";
import { WatcherForm } from "./WatcherForm";

const settingsKey = ({ id, title, strategy, mode, intervalSec, spec, editorMode }: Watcher) =>
  JSON.stringify([id, title, strategy, mode, intervalSec, spec, editorMode]);

export function App() {
  useTheme();
  const language = useLanguage();
  // Outside the re-keyed <main>: switching language keeps the open tab.
  const [tab, setTab] = useState("watchers");
  const [list, , watchersLoaded] = useStorageItem(watchers);
  const [config, , channelsLoaded] = useStorageItem(channels);
  const [current, setSettings] = useStorageItem(settings);

  return (
    <main key={language} className="mx-auto grid max-w-3xl gap-6 p-6 sm:p-8">
      <header className="flex items-center gap-3">
        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <TicketIcon className="size-4" aria-hidden="true" />
        </span>
        <h1 className="font-semibold text-xl">{t("optionsTitle")}</h1>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="watchers">{t("nav_watchers")}</TabsTrigger>
          <TabsTrigger value="channels">{t("nav_channels")}</TabsTrigger>
          <TabsTrigger value="appearance">{t("nav_appearance")}</TabsTrigger>
        </TabsList>

        <TabsContent value="watchers" className="grid gap-4 pt-4">
          <p className="text-muted-foreground text-sm">{t("watchersHelp")}</p>
          {watchersLoaded && list.length === 0 && (
            <p className="rounded-lg border p-6 text-center text-muted-foreground text-sm">
              {t("noWatchers")}
            </p>
          )}
          {sortWatchers(list).map((watcher) => (
            // Remount when the saved settings change (not on every status change).
            <WatcherForm key={settingsKey(watcher)} watcher={watcher} />
          ))}
        </TabsContent>

        <TabsContent value="channels" className="grid gap-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("nav_channels")}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6">
              <ChannelsForm key={String(channelsLoaded)} initial={config} />
              <ChannelsFooter className="border-t pt-4" />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appearance" className="pt-4">
          <Card>
            <CardContent className="grid gap-4">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="theme">{t("themeLabel")}</Label>
                <Select
                  value={current.theme}
                  onValueChange={(theme: ThemePreference) => setSettings({ ...current, theme })}
                >
                  <SelectTrigger id="theme" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="system">{t("themeSystem")}</SelectItem>
                    <SelectItem value="light">{t("themeLight")}</SelectItem>
                    <SelectItem value="dark">{t("themeDark")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="language">{t("languageLabel")}</Label>
                <Select
                  value={current.language}
                  onValueChange={(language: LanguagePreference) =>
                    setSettings({ ...current, language })
                  }
                >
                  <SelectTrigger id="language" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="system">{t("languageSystem")}</SelectItem>
                    <SelectItem value="en" lang="en">
                      {t("languageEn")}
                    </SelectItem>
                    <SelectItem value="fr" lang="fr">
                      {t("languageFr")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </main>
  );
}
