import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Switch } from "@repo/ui/components/switch";
import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { browser } from "wxt/browser";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { type Settings, settings } from "@/lib/storage";
import { attempt, runCommand } from "./actions";
import { DataSection } from "./DataSection";
import { PROPOSALS_URL, proposeUrl } from "./feedback";
import { ListsSection } from "./ListsSection";
import { Box, Line, Section } from "./Section";
import { SitesSection } from "./SitesSection";
import { TypesSection } from "./TypesSection";
import { useBlockedSites } from "./use-permissions";

export function SettingsPage({ library }: { library: Library }) {
  const active = useMemo(() => library.sites.filter((site) => site.enabled), [library.sites]);
  const blocked = useBlockedSites(active);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-9 px-6 py-6">
      <h1 className="font-semibold text-xl">{t("optSettings")}</h1>
      <ListsSection />
      <TypesSection library={library} />
      <SitesSection library={library} blocked={blocked} />
      <PreferencesSections />
      <IgnoredSection library={library} />
      <ShortcutsSection />
      <DataSection library={library} blocked={blocked} />
      <FeedbackSection />
    </main>
  );
}

const OFFERS = [
  ["pages", "optOfferPages"],
  ["open", "optOfferOpen"],
  ["never", "optOfferNever"],
] as const satisfies readonly [Settings["offer"], string][];

const THEMES = [
  ["system", "optThemeSystem"],
  ["light", "optThemeLight"],
  ["dark", "optThemeDark"],
] as const satisfies readonly [Settings["theme"], string][];

/** Each one in its own language, whatever the current one. */
const LANGUAGE_NAMES = [
  ["fr", "optLanguageFr"],
  ["en", "optLanguageEn"],
] as const satisfies readonly [Settings["language"], string][];

function PreferencesSections() {
  const [current, setSettings, loaded] = useStorageItem(settings);
  const themeId = useId();
  const rateId = useId();
  const languageId = useId();
  const change = (patch: Partial<Settings>) =>
    void attempt(() => setSettings({ ...current, ...patch }));
  const pick = <T extends string>(options: readonly (readonly [T, string])[], value: string) =>
    options.find(([option]) => option === value)?.[0];
  return (
    <>
      <Section title={t("optOffers")}>
        <Box>
          <Line title={t("optOffer")} text={t("optOfferText")}>
            <Select
              value={current.offer}
              disabled={!loaded}
              onValueChange={(value) => {
                const offer = pick(OFFERS, value);
                if (offer) {
                  change({ offer });
                }
              }}
            >
              <SelectTrigger aria-label={t("optOfferWhen")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OFFERS.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {t(label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Line>
          <Line title={t("optRate")} text={t("optRateText")} labelFor={rateId}>
            <Switch
              id={rateId}
              checked={current.askRating}
              disabled={!loaded}
              onCheckedChange={(askRating) => change({ askRating })}
            />
          </Line>
        </Box>
      </Section>
      <Section title={t("optAppearance")}>
        <Box>
          <Line title={t("optLanguage")} labelFor={languageId}>
            <Select
              value={current.language}
              disabled={!loaded}
              onValueChange={(value) => {
                const language = pick(LANGUAGE_NAMES, value);
                if (language) {
                  change({ language });
                }
              }}
            >
              <SelectTrigger id={languageId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGE_NAMES.map(([value, label]) => (
                  <SelectItem key={value} value={value} lang={value}>
                    {t(label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Line>
          <Line title={t("optTheme")} labelFor={themeId}>
            <Select
              value={current.theme}
              disabled={!loaded}
              onValueChange={(value) => {
                const theme = pick(THEMES, value);
                if (theme) {
                  change({ theme });
                }
              }}
            >
              <SelectTrigger id={themeId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THEMES.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {t(label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Line>
        </Box>
      </Section>
    </>
  );
}

function IgnoredSection({ library }: { library: Library }) {
  const { ignored, sites } = library;
  const siteName = (id: string) => sites.find((site) => site.id === id)?.name;
  return (
    <Section title={t("optIgnored")} count={ignored.length}>
      <p className="text-muted-foreground text-sm">
        {ignored.length === 0 ? t("optNoIgnored") : t("optIgnoredText")}
      </p>
      {ignored.length > 0 && (
        <Box>
          {ignored
            .toSorted((a, b) => b.at - a.at)
            .map(({ id, title, siteId, key }) => {
              const name = title || key;
              const site = siteName(siteId);
              return (
                <Line
                  key={id}
                  title={name}
                  text={site ? t("optIgnoredOn", site) : t("optIgnoredDone")}
                >
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t("optUnignoreWork", name)}
                    onClick={() =>
                      void runCommand({ type: "unignore", id }, t("optUnignored", name))
                    }
                  >
                    {t("optUnignore")}
                  </Button>
                </Line>
              );
            })}
        </Box>
      )}
    </Section>
  );
}

const COMMAND_NAMES: Record<string, "commandPanel" | "commandResume"> = {
  _execute_action: "commandPanel",
  resume: "commandResume",
};

interface Shortcut {
  name: string;
  description: string;
  shortcut: string;
}

function ShortcutsSection() {
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);

  useEffect(() => {
    const load = async () => {
      const commands = await browser.commands.getAll();
      setShortcuts(
        commands.map(({ name = "", description = "", shortcut = "" }) => ({
          name,
          shortcut,
          description: COMMAND_NAMES[name] ? t(COMMAND_NAMES[name]) : description || name,
        })),
      );
    };
    const refresh = () => void attempt(load);
    refresh();
    // They are changed in another tab: read again when the user comes back.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  return (
    <Section title={t("optShortcuts")}>
      <Box>
        {shortcuts.map(({ name, description, shortcut }) => (
          <Line key={name} title={description}>
            {shortcut ? (
              <kbd className="rounded-md border bg-muted px-2 py-1 font-sans text-xs">
                {shortcut}
              </kbd>
            ) : (
              <span className="text-muted-foreground text-sm">{t("optShortcutNone")}</span>
            )}
          </Line>
        ))}
      </Box>
      <p className="text-muted-foreground text-sm">
        {import.meta.env.FIREFOX ? t("optShortcutsFirefox") : t("optShortcutsChrome")}
      </p>
    </Section>
  );
}

function FeedbackSection() {
  const { version } = browser.runtime.getManifest();
  const links = [
    [proposeUrl(version, import.meta.env.FIREFOX ? "Firefox" : "Chrome"), t("optPropose")],
    [PROPOSALS_URL, t("optProposals")],
  ] as const;
  return (
    <Section title={t("optFeedback")}>
      <p className="text-muted-foreground text-sm">{t("optFeedbackText")}</p>
      <div className="flex flex-wrap gap-2">
        {links.map(([href, label]) => (
          <Button key={href} asChild variant="outline">
            <a href={href} target="_blank" rel="noreferrer">
              {label}
              <ExternalLinkIcon aria-hidden="true" />
            </a>
          </Button>
        ))}
      </div>
    </Section>
  );
}
