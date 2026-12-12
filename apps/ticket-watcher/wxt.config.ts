import { defineExtensionConfig } from "@repo/wxt-config";

// Only what is specific to this extension: everything else comes from the shared preset.
export default defineExtensionConfig({
  manifest: {
    // Each permission and host pattern is justified in README.md.
    permissions: [
      "storage",
      "alarms",
      "notifications",
      "offscreen",
      "scripting",
      "activeTab",
      "power",
    ],
    // Requested at runtime, one site at a time: the watched sites and the push servers.
    optional_host_permissions: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
  },
});
