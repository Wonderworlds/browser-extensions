import "@repo/ui/theme.css";
import { mountPage } from "@repo/extension-kit/page";
import { Localized } from "@/components/Localized";
import { App } from "./App";

mountPage(
  <Localized>
    <App />
  </Localized>,
);
