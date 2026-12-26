import "@repo/ui/theme.css";
import { mountPage } from "@repo/extension-kit/page";
import { browser } from "wxt/browser";
import { t } from "@/lib/i18n";
import { App } from "./App";

document.documentElement.lang = browser.i18n.getUILanguage();
document.title = t("extName");
mountPage(<App />);
