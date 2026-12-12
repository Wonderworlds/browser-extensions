import { defineExtensionConfig } from "@repo/wxt-config";

// Requested at runtime, one site at a time: the watched sites and the push servers.
const HOSTS = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"];
const PERMISSIONS = ["storage", "alarms", "notifications", "scripting", "activeTab"];

// Only what is specific to this extension: everything else comes from the shared preset.
// Each permission and host pattern is justified in README.md.
export default defineExtensionConfig({
  manifest: ({ browser }) =>
    browser === "firefox"
      ? {
          // Firefox build is MV2 (`--mv2`): its background page is persistent and runs the clock
          // itself, so no `offscreen` nor `power`; host patterns are optional permissions there.
          permissions: PERMISSIONS,
          optional_permissions: HOSTS,
          browser_specific_settings: {
            gecko: {
              id: "ticket-watcher@extensions.local",
              // 140: first version with built-in data consent (`data_collection_permissions`).
              strict_min_version: "140.0",
              // Nothing leaves the browser by default (desktop alerts). Enabling ntfy or Telegram
              // sends the watched page's URL, title and found text to the server you chose: asked
              // then, with the host permission (`dataConsent` in src/lib/platform.ts).
              data_collection_permissions: {
                required: ["none"],
                optional: ["browsingActivity", "websiteContent"],
              },
            },
          },
        }
      : {
          permissions: [...PERMISSIONS, "offscreen", "power"],
          optional_host_permissions: HOSTS,
        },
});
