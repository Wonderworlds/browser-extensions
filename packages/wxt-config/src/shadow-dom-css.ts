import type { Plugin } from "vite";

const PROPERTY_RULE = /@property\s+(--[\w-]+)\s*\{([^}]*)\}/g;
const INITIAL_VALUE = /initial-value\s*:\s*([^;]+);?/;

/**
 * Tailwind v4 declares its internal variables (`--tw-shadow`, `--tw-ring-color`, ...) with
 * `@property`, which browsers ignore inside a Shadow DOM: utilities such as `shadow-*`,
 * `ring-*` or `translate-*` then silently break in content-script UIs.
 *
 * This rewrites each registered property into a plain declaration on every element, in the
 * lowest-priority `properties` layer, exactly like Tailwind's own fallback for old browsers.
 */
export function addShadowDomPropertyFallback(css: string): string {
  const declarations: string[] = [];
  for (const [, name, body] of css.matchAll(PROPERTY_RULE)) {
    const value = body?.match(INITIAL_VALUE)?.[1]?.trim();
    declarations.push(`${name}:${value ?? "initial"}`);
  }
  if (declarations.length === 0) {
    return css;
  }
  const fallback = `@layer properties{:host,*,::before,::after,::backdrop{${declarations.join(";")}}}`;
  return `${css}\n${fallback}\n`;
}

/** Vite plugin applying {@link addShadowDomPropertyFallback} to every emitted CSS file. */
export function shadowDomCssFallback(): Plugin {
  return {
    name: "repo:shadow-dom-css-fallback",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "asset" && file.fileName.endsWith(".css")) {
          const source =
            typeof file.source === "string" ? file.source : new TextDecoder().decode(file.source);
          file.source = addShadowDomPropertyFallback(source);
        }
      }
    },
  };
}
