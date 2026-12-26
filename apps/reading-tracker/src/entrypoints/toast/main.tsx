import "@repo/ui/theme.css";
import "./style.css";
import { mountPage } from "@repo/extension-kit/page";
import { browser } from "wxt/browser";
import { App } from "./App";

document.documentElement.lang = browser.i18n.getUILanguage();
mountPage(<App />);
