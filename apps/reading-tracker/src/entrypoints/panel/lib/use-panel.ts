import { createLogger } from "@repo/extension-kit/logger";
import { createContext, useContext, useMemo } from "react";
import { toast } from "sonner";
import { browser } from "wxt/browser";
import type { Command } from "@/lib/commands";
import { dockPanel } from "@/lib/dock";
import { t } from "@/lib/i18n";
import type { ScannedList } from "@/lib/model";
import { askPermission, canAskPermission } from "@/lib/permission";
import { messaging } from "@/lib/protocol";
import type { PickTarget, Toast } from "@/lib/tab-state";

const log = createLogger("panel");

export type View =
  | { kind: "library" }
  | { kind: "work"; workId: string }
  | { kind: "add"; tab: "work" | "import" };

/** What the user may do in the panel. Failures are told once, here. */
export interface PanelActions {
  /** Applies the commands in order; the undo of the last one, null when nothing changed. */
  run: (...commands: Command[]) => Promise<string | null>;
  undo: (undo: string) => Promise<boolean>;
  /** Message inside the panel, with "Undo". */
  notify: (message: string, undo?: string | null) => void;
  /** Toast in the page. */
  showInPage: (toast: Toast) => Promise<void>;
  open: (
    workId: string,
    options: { newTab: boolean; chapter?: number; siteId?: string },
  ) => Promise<void>;
  back: () => Promise<void>;
  /** Forgets the page left: nothing offers to go back to it any more. */
  stay: () => Promise<void>;
  options: (section: "library" | "settings" | "tags") => Promise<void>;
  dock: () => Promise<void>;
  undock: () => Promise<void>;
  close: () => Promise<void>;
  /** Asks the browser for the site, then follows it. Call it directly in a click. */
  followSite: (origin: string) => Promise<void>;
  /** Asks the browser, once, to tell the address of the open tab. Call it directly in a click. */
  allowAddresses: () => Promise<void>;
  link: (workId: string) => Promise<boolean>;
  /** Reads the page again: a work of the library may now be recognised. */
  readPage: () => Promise<void>;
  pick: (target: PickTarget) => Promise<void>;
  cancelPick: () => Promise<void>;
  /** Lists of works of the page; null when it cannot be read. */
  scan: () => Promise<ScannedList[] | null>;
  /** Tags given by the site to the work of the page, or to the one at `url`. */
  siteTags: (url?: string) => Promise<string[] | null>;
  setPeek: (peek: boolean) => Promise<void>;
  /** Shows another list in this window. false: wrong password. undefined: it failed. */
  chooseList: (listId: string, password?: string) => Promise<boolean | undefined>;
  /** Replaces a forgotten password. */
  resetPassword: (listId: string, password: string) => Promise<boolean | undefined>;
}

export interface Panel {
  tabId: number | null;
  /** List displayed. */
  listId: string;
  /** Displayed over the page, not in the browser's side panel. */
  framed: boolean;
  actions: PanelActions;
  go: (view: View) => void;
}

export const PanelContext = createContext<Panel | null>(null);

export function usePanel(): Panel {
  const panel = useContext(PanelContext);
  if (!panel) {
    throw new Error("usePanel must be used inside the panel");
  }
  return panel;
}

/** Ctrl, cmd or middle click: open in a new tab. */
export const wantsNewTab = (event: { ctrlKey: boolean; metaKey: boolean; button: number }) =>
  event.ctrlKey || event.metaKey || event.button === 1;

function createActions(tabId: number | null, listId: string, framed: boolean): PanelActions {
  const tab = tabId === null ? {} : { tabId };

  /** Runs `action`; on failure tells the user and answers `fallback`. */
  async function attempt<T>(action: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await action();
    } catch (error) {
      log.error("Action failed", error);
      toast.error(t("panelError"));
      return fallback;
    }
  }
  const send = (action: () => Promise<unknown>) =>
    attempt<void>(async () => {
      await action();
    }, undefined);

  const undo = (id: string) =>
    attempt(async () => {
      const undone = await messaging.sendMessage("library.undo", { undo: id });
      if (!undone) {
        toast.error(t("panelUndoLate"));
      }
      return undone;
    }, false);

  return {
    undo,
    run: (...commands) =>
      attempt(async () => {
        let last: string | null = null;
        for (const command of commands) {
          last = (await messaging.sendMessage("library.run", { ...command, listId })).undo;
        }
        return last;
      }, null),
    notify: (message, id) => {
      toast(message, id ? { action: { label: t("undo"), onClick: () => void undo(id) } } : {});
    },
    showInPage: (content) =>
      send(() => messaging.sendMessage("toast.show", { ...tab, toast: content })),
    open: (workId, options) =>
      send(async () => {
        if (!(await messaging.sendMessage("nav.openWork", { ...tab, workId, ...options }))) {
          toast.error(t("panelNoAddress"));
        }
      }),
    back: () => send(() => messaging.sendMessage("nav.back", tab)),
    stay: () => send(() => messaging.sendMessage("nav.stay", tab)),
    options: (section) => send(() => messaging.sendMessage("nav.options", { section })),
    // No `await` before `dockPanel`: the browser wants the click itself.
    dock: () => send(() => (tabId === null ? Promise.resolve() : dockPanel(tabId))),
    undock: () =>
      send(async () => {
        await messaging.sendMessage("panel.dock", { ...tab, docked: false });
        closeWindow(framed);
      }),
    close: () =>
      send(async () => {
        await messaging.sendMessage("panel.close", tab);
        closeWindow(framed);
      }),
    followSite: (origin) =>
      send(async () => {
        if (!canAskPermission()) {
          await messaging.sendMessage("site.askPermission", { ...tab, origin });
        } else if (await askPermission([origin])) {
          await messaging.sendMessage("site.granted", { ...tab, origin, granted: true });
        } else {
          toast.error(t("panelSiteRefused"));
        }
      }),
    allowAddresses: () =>
      send(async () => {
        if (!(await browser.permissions.request({ permissions: ["tabs"] }))) {
          toast.error(t("panelSiteAllowRefused"));
        }
      }),
    link: (workId) =>
      attempt(async () => {
        await messaging.sendMessage("work.link", { ...tab, workId });
        return true;
      }, false),
    readPage: () => send(() => messaging.sendMessage("page.analyse", tab)),
    pick: (target) =>
      send(async () => {
        if (!(await messaging.sendMessage("page.pick", { ...tab, target }))) {
          toast.error(t("importUnreadable"));
        }
      }),
    cancelPick: () => send(() => messaging.sendMessage("page.cancelPick", tab)),
    scan: () => attempt(() => messaging.sendMessage("page.scan", tab), null),
    siteTags: async (url) =>
      tabId === null
        ? null
        : messaging.sendMessage("page.tags", { tabId, ...(url === undefined ? {} : { url }) }),
    setPeek: (peek) => send(() => messaging.sendMessage("reading.peek", { ...tab, peek })),
    chooseList: (chosen, password) => {
      toast.dismiss(); // A message may name a work of the list left.
      return attempt<boolean | undefined>(
        () =>
          messaging.sendMessage("list.choose", {
            ...tab,
            listId: chosen,
            ...(password === undefined ? {} : { password }),
          }),
        undefined,
      );
    },
    resetPassword: (forgotten, password) =>
      attempt<boolean | undefined>(
        () =>
          messaging.sendMessage("list.protect", { listId: forgotten, password, forgotten: true }),
        undefined,
      ),
  };
}

/** The browser's side panel closes itself; a frame is removed by the content script. */
function closeWindow(framed: boolean): void {
  if (!framed) {
    window.close();
  }
}

export function usePanelActions(
  tabId: number | null,
  listId: string,
  framed: boolean,
): PanelActions {
  return useMemo(() => createActions(tabId, listId, framed), [tabId, listId, framed]);
}
