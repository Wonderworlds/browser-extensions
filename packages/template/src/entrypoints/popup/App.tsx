import { useStorageItem } from "@repo/extension-kit/react";
import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { Label } from "@repo/ui/components/label";
import { Separator } from "@repo/ui/components/separator";
import { Switch } from "@repo/ui/components/switch";
import { SettingsIcon } from "lucide-react";
import { browser } from "wxt/browser";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import { clickCount, settings } from "@/lib/storage";
import { useTheme } from "@/lib/use-theme";

export function App() {
  useTheme();
  const [current, setSettings] = useStorageItem(settings);
  const [count] = useStorageItem(clickCount);

  return (
    <main className="grid gap-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="font-semibold text-base">{t("popupTitle")}</h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("openOptions")}
          onClick={() => browser.runtime.openOptionsPage()}
        >
          <SettingsIcon />
        </Button>
      </header>

      <div className="flex items-center justify-between">
        <Label htmlFor="enabled">{t("enabledLabel")}</Label>
        <Switch
          id="enabled"
          checked={current.enabled}
          onCheckedChange={(enabled) => setSettings({ ...current, enabled })}
        />
      </div>

      <Separator />

      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-sm">{t("clickCount")}</span>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{count}</Badge>
          <Button
            variant="outline"
            size="sm"
            disabled={count === 0}
            onClick={() => messaging.sendMessage("resetClicks", undefined)}
          >
            {t("reset")}
          </Button>
        </div>
      </div>
    </main>
  );
}
