/**
 * Global bun:test preload (see bunfig.toml).
 * - happy-dom provides window/document for component tests.
 * - WXT's in-memory fake browser stands in for the `browser`/`chrome` extension APIs,
 *   so storage and messaging code can run without a real browser.
 */
import { afterEach } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { fakeBrowser } from "wxt/testing/fake-browser";

GlobalRegistrator.register();

Object.assign(globalThis, { browser: fakeBrowser, chrome: fakeBrowser });

afterEach(() => {
  fakeBrowser.reset();
});
