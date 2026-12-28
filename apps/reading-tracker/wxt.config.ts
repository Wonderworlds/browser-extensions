import { defineExtensionConfig } from "@repo/wxt-config";

// Requested at runtime, one site at a time, when the user follows it.
const HOSTS = ["https://*/*", "http://*/*"];

/** Frames that the content script displays over the page: they must be loadable from any site. */
const FRAMES = ["panel.html", "toast.html"];

/**
 * End-to-end tests only (`E2E=1`): a headless Chrome cannot answer the permission prompt, so the
 * local test sites are allowed at install. Never set for a published build.
 */
const testHosts =
  process.env["E2E"] === "1"
    ? {
        host_permissions: [
          "http://127.0.0.1/*",
          "http://localhost/*",
          "http://127.0.0.2/*",
          "http://127.0.0.3/*",
        ],
      }
    : {};

if (process.env["E2E"] === "1" && !process.env["OUT_DIR"]) {
  throw new Error("E2E=1 is for test builds only: run scripts/build-e2e.ts");
}

/** Opera has its own sidebar (`sidebar_action`) and no `chrome.sidePanel`. */
const hasSidePanel = (browser: string) => browser !== "firefox" && browser !== "opera";

// Each permission and host pattern is justified in README.md.
export default defineExtensionConfig({
  // Test builds never replace the ones to install.
  ...(process.env["OUT_DIR"] ? { outDir: process.env["OUT_DIR"] } : {}),
  manifest: ({ browser }) => ({
    // Texts of the manifest, for browsers neither in French nor in English.
    default_locale: "fr",
    permissions: [
      "storage",
      "activeTab",
      "scripting",
      "contextMenus",
      "unlimitedStorage",
      ...(hasSidePanel(browser) ? ["sidePanel"] : []),
    ],
    optional_permissions: ["tabs"],
    optional_host_permissions: HOSTS,
    ...testHosts,
    action: { default_title: "__MSG_actionTitle__" },
    web_accessible_resources: [{ resources: FRAMES, matches: HOSTS }],
    commands: {
      _execute_action: {
        suggested_key: { default: "Alt+Shift+L" },
        description: "__MSG_commandPanel__",
      },
      resume: {
        suggested_key: { default: "Alt+Shift+K" },
        description: "__MSG_commandResume__",
      },
    },
    ...(browser === "firefox"
      ? {
          sidebar_action: {
            default_panel: "panel.html",
            default_title: "__MSG_extName__",
            open_at_install: false,
          },
          browser_specific_settings: {
            gecko: {
              id: "reading-tracker@extensions.local",
              // 140: first version with built-in data consent (`data_collection_permissions`).
              strict_min_version: "140.0",
              // The library never leaves the browser, except in a file exported by the user.
              data_collection_permissions: { required: ["none"] },
            },
          },
        }
      : {}),
    ...(browser === "opera"
      ? {
          sidebar_action: {
            default_panel: "panel.html",
            default_title: "__MSG_extName__",
            default_icon: { "16": "icon/16.png", "32": "icon/32.png", "48": "icon/48.png" },
          },
        }
      : {}),
    ...(hasSidePanel(browser) ? { side_panel: { default_path: "panel.html" } } : {}),
  }),
});
