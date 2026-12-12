import { defineExtensionConfig } from "@repo/wxt-config";

// Only what is specific to this extension: everything else comes from the shared preset.
export default defineExtensionConfig({
  manifest: {
    // Each permission must be justified in README.md.
    permissions: ["storage"],
  },
});
