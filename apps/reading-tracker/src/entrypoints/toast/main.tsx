import "@repo/ui/theme.css";
import "./style.css";
import { mountPage } from "@repo/extension-kit/page";
import { Localized } from "@/components/Localized";
import { App } from "./App";

mountPage(
  <Localized>
    <App />
  </Localized>,
);
