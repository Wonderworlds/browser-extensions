import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { Switch } from "@repo/ui/components/switch";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { browser } from "wxt/browser";
import { t } from "@/lib/i18n";
import { type Channels, channelsSchema } from "@/lib/model";
import { TELEGRAM_API } from "@/lib/notifiers/telegram";
import { remotePermissions } from "@/lib/platform";
import { channels } from "@/lib/storage";
import { originPattern, randomTopic } from "@/lib/ui";

/** Sites the background must be allowed to post to for these channels. */
export function channelOrigins(config: Channels): string[] {
  const origins: string[] = [];
  if (config.ntfy.enabled) {
    const pattern = originPattern(config.ntfy.server);
    if (pattern) {
      origins.push(pattern);
    }
  }
  if (config.telegram.enabled) {
    origins.push(`${TELEGRAM_API}/*`);
  }
  return origins;
}

function Row({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Desktop, ntfy and Telegram settings. Secrets stay in local storage. */
export function ChannelsForm({ initial }: { initial: Channels }) {
  const [draft, setDraft] = useState(initial);
  const update = <K extends keyof Channels>(key: K, value: Partial<Channels[K]>) =>
    setDraft((current) => ({ ...current, [key]: { ...current[key], ...value } }));

  const save = () => {
    const parsed = channelsSchema.safeParse(draft);
    if (!parsed.success) {
      toast.error(t("invalidForm"));
      return;
    }
    const origins = channelOrigins(parsed.data);
    // First call of the click handler: Chrome requires the user gesture.
    const allowed =
      origins.length > 0
        ? browser.permissions.request(remotePermissions(origins))
        : Promise.resolve(true);
    void allowed.then(async (granted) => {
      if (!granted) {
        toast.error(t("permissionDenied"));
        return;
      }
      await channels.setValue(parsed.data);
      toast.success(t("saved"));
    });
  };

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className="text-muted-foreground text-sm">{t("channelsHelp")}</p>

      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">{t("channel_desktop")}</legend>
        <Row id="desktop-enabled" label={t("enabled")}>
          <Switch
            id="desktop-enabled"
            checked={draft.desktop.enabled}
            onCheckedChange={(enabled) => update("desktop", { enabled })}
          />
        </Row>
        <Row id="desktop-sound" label={t("desktopSound")}>
          <Switch
            id="desktop-sound"
            checked={draft.desktop.sound}
            onCheckedChange={(sound) => update("desktop", { sound })}
          />
        </Row>
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">{t("channel_ntfy")}</legend>
        <p className="text-muted-foreground text-xs">{t("ntfyHelp")}</p>
        <Row id="ntfy-enabled" label={t("enabled")}>
          <Switch
            id="ntfy-enabled"
            checked={draft.ntfy.enabled}
            onCheckedChange={(enabled) => update("ntfy", { enabled })}
          />
        </Row>
        <div className="grid gap-1.5">
          <Label htmlFor="ntfy-server">{t("ntfyServer")}</Label>
          <Input
            id="ntfy-server"
            type="url"
            value={draft.ntfy.server}
            onChange={(event) => update("ntfy", { server: event.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ntfy-topic">{t("ntfyTopic")}</Label>
          <div className="flex gap-2">
            <Input
              id="ntfy-topic"
              value={draft.ntfy.topic}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => update("ntfy", { topic: event.target.value })}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => update("ntfy", { topic: randomTopic() })}
            >
              {t("generateTopic")}
            </Button>
          </div>
        </div>
        <Row id="ntfy-urgent" label={t("ntfyUrgent")}>
          <Switch
            id="ntfy-urgent"
            checked={draft.ntfy.urgent}
            onCheckedChange={(urgent) => update("ntfy", { urgent })}
          />
        </Row>
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">{t("channel_telegram")}</legend>
        <p className="text-muted-foreground text-xs">{t("telegramHelp")}</p>
        <Row id="telegram-enabled" label={t("enabled")}>
          <Switch
            id="telegram-enabled"
            checked={draft.telegram.enabled}
            onCheckedChange={(enabled) => update("telegram", { enabled })}
          />
        </Row>
        <div className="grid gap-1.5">
          <Label htmlFor="telegram-token">{t("telegramToken")}</Label>
          <Input
            id="telegram-token"
            type="password"
            autoComplete="off"
            value={draft.telegram.token}
            onChange={(event) => update("telegram", { token: event.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="telegram-chat">{t("telegramChatId")}</Label>
          <Input
            id="telegram-chat"
            autoComplete="off"
            value={draft.telegram.chatId}
            onChange={(event) => update("telegram", { chatId: event.target.value })}
          />
        </div>
      </fieldset>

      <Button type="submit" className="justify-self-end">
        {t("save")}
      </Button>
    </form>
  );
}
