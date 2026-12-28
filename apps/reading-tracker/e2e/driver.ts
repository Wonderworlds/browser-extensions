/** One headless browser with the extension loaded, driven the same way in Chrome and Firefox. */

export type FrameName = "panel" | "toast";

export interface Driver {
  readonly name: "chrome" | "firefox" | "opera";
  /** Loads an address in the current tab. */
  goto(url: string): Promise<void>;
  url(): Promise<string>;
  /** Evaluates an expression in the page. */
  page<T = unknown>(expression: string): Promise<T>;
  /** Evaluates an expression in a frame of the extension; undefined when it is not displayed. */
  frame<T = unknown>(name: FrameName, expression: string): Promise<T | undefined>;
  /** Real mouse click on the first element that matches `find` (an expression) in a frame. */
  clickIn(name: FrameName | "page", find: string, options?: { ctrl?: boolean }): Promise<boolean>;
  /** Real mouse drag in the page, over an element: from and to are parts of its width. */
  drag(find: string, from: number, to: number): Promise<boolean>;
  /** Clicks the toolbar icon. */
  icon(): Promise<void>;
  /** Answers "allow" in the window that asks for the permission, in the browsers that open one. */
  allow(): Promise<unknown>;
  /** Opens a page of the extension in the current tab. */
  openOptions(hash: string): Promise<void>;
  tabCount(): Promise<number>;
  /** The browser's own side panel shows the extension (only in Chrome: elsewhere the page is narrowed). */
  hasSidePanel(): Promise<boolean>;
  /** Chrome only: clicks a button of the side panel. false when it is not there. */
  clickInSidePanel(label: string): Promise<boolean>;
  /** Clicks "Détacher" where the docked panel is. */
  undock(): Promise<unknown>;
  /** Closes the tabs opened besides the current one. */
  closeOthers(): Promise<void>;
  /** Screenshot of the page with its frames (png). */
  shot(path: string): Promise<void>;
  /** Errors logged by the extension's own pages. */
  errors(): Promise<string[]>;
  close(): Promise<void>;
}

/** Waits until `check` gives something truthy. */
export async function until<T>(
  what: string,
  check: () => Promise<T>,
  timeout = 8_000,
): Promise<NonNullable<T>> {
  const deadline = Date.now() + timeout;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) {
        return value;
      }
      last = value;
    } catch (error) {
      last = error;
    }
    await Bun.sleep(120);
  }
  throw new Error(`Timeout: ${what} (last: ${String(last).slice(0, 600)})`);
}

/** Expression finding a control by its visible text or accessible name. */
export const byText = (
  text: string,
  selector = "button, a, [role=option], label, summary, [role=menuitem]",
) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ((e.getAttribute("aria-label") || e.textContent || "").replace(/\\s+/g, " ").trim()).startsWith(${JSON.stringify(text)}) && e.getClientRects().length > 0)`;
