import { t } from "@/lib/i18n";
import { useTheme } from "@/lib/use-theme";

export function App() {
  useTheme();
  return <main>{t("extName")}</main>;
}
