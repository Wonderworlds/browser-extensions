import { useStorageItem } from "@repo/extension-kit/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";
import { t } from "@/lib/i18n";
import { settings } from "@/lib/storage";
import { useTheme } from "@/lib/use-theme";
import { SettingsForm } from "./SettingsForm";

export function App() {
  useTheme();
  const [current, setSettings, loaded] = useStorageItem(settings);

  return (
    <main className="mx-auto max-w-xl p-8">
      <Card>
        <CardHeader>
          <CardTitle>{t("optionsTitle")}</CardTitle>
          <CardDescription>{t("optionsDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Remount once loaded so the form starts from the stored values. */}
          <SettingsForm key={String(loaded)} defaultValues={current} onSubmit={setSettings} />
        </CardContent>
      </Card>
    </main>
  );
}
