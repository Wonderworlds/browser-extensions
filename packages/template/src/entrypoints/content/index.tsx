import "./style.css";
import { mountShadowUi } from "@repo/extension-kit/shadow-ui";
import { defineContentScript } from "wxt/utils/define-content-script";
import { settings } from "@/lib/storage";
import { Widget } from "./Widget";

export default defineContentScript({
  // Keep matches as narrow as possible: every host here is a permission warning for users.
  matches: ["https://example.com/*"],
  cssInjectionMode: "ui",

  async main(ctx) {
    const { enabled } = await settings.getValue();
    if (!enabled) {
      return;
    }
    await mountShadowUi(ctx, {
      name: "template-widget",
      position: "overlay",
      alignment: "bottom-right",
      zIndex: 2147483647,
      children: <Widget />,
    });
  },
});
