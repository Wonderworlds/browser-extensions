import { basename } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type UserConfig, type UserManifest, type UserManifestFn } from "wxt";
import { shadowDomCssFallback } from "./shadow-dom-css";

export { addShadowDomPropertyFallback, shadowDomCssFallback } from "./shadow-dom-css";

export interface ExtensionConfig extends Omit<UserConfig, "manifest"> {
  /**
   * Manifest fields specific to this extension. Name and description default to the
   * `extName` / `extDescription` i18n messages from `public/_locales`.
   * Every permission added here must be justified in the extension's README.
   * A function receives the target (`browser`, `manifestVersion`) for per-browser manifests.
   */
  manifest?: UserManifest | UserManifestFn;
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
    manifest: async (env) => ({
      name: "__MSG_extName__",
      description: "__MSG_extDescription__",
      default_locale: "en",
      // Chrome-only key: Firefox warns about it, and uses `browser_specific_settings` instead.
      ...(env.browser === "firefox" ? {} : { minimum_chrome_version: "120" }),
      ...(typeof manifest === "function" ? await manifest(env) : manifest),
    }),
    zip: {
      // Folder name: WXT would turn the package name `@apps/foo` into `appsfoo`.
      name: basename(process.cwd()),
      artifactTemplate: "{{name}}-{{version}}-{{browser}}.zip",
    },
    ...overrides,
  });
}
