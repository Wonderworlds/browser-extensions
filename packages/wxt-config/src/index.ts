import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type UserConfig, type UserManifest } from "wxt";
import { shadowDomCssFallback } from "./shadow-dom-css";

export { addShadowDomPropertyFallback, shadowDomCssFallback } from "./shadow-dom-css";

export interface ExtensionConfig extends Omit<UserConfig, "manifest"> {
  /**
   * Manifest fields specific to this extension. Name and description default to the
   * `extName` / `extDescription` i18n messages from `public/_locales`.
   * Every permission added here must be justified in the extension's README.
   */
  manifest?: UserManifest;
}

/**
 * Shared WXT preset for every extension of the monorepo: React, Tailwind v4, MV3, i18n,
 * `src/` layout and Shadow-DOM-safe CSS. Extension configs only describe what is specific.
 */
export function defineExtensionConfig({
  manifest = {},
  vite,
  ...overrides
}: ExtensionConfig = {}): UserConfig {
  return defineConfig({
    srcDir: "src",
    // Explicit imports only: greppable, understood by every tool, no magic globals.
    imports: false,
    modules: ["@wxt-dev/module-react"],
    manifestVersion: 3,
    vite: async (env) => {
      const extra = (await vite?.(env)) ?? {};
      return {
        ...extra,
        plugins: [tailwindcss(), shadowDomCssFallback(), ...(extra.plugins ?? [])],
      };
    },
    manifest: {
      name: "__MSG_extName__",
      description: "__MSG_extDescription__",
      default_locale: "en",
      minimum_chrome_version: "120",
      ...manifest,
    },
    zip: {
      artifactTemplate: "{{name}}-{{version}}-{{browser}}.zip",
    },
    ...overrides,
  });
}
