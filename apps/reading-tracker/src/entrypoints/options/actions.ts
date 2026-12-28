import { createLogger } from "@repo/extension-kit/logger";
import { toast } from "sonner";
import { browser } from "wxt/browser";
import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";

const log = createLogger("options");

/** Runs an action started by the user and tells when it fails. */
export async function attempt<T>(action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch (error) {
    log.error("Action failed", error);
    toast.error(t("toastFailed"));
    return undefined;
  }
}

async function undoChange(undo: string, onUndone?: () => unknown): Promise<void> {
  if (await messaging.sendMessage("library.undo", { undo })) {
    await onUndone?.();
  } else {
    toast.error(t("toastTooLate"));
  }
}

/** Tells what was done, with a button to undo it. */
export function announce(message: string, undo: string | null, onUndone?: () => unknown): void {
  toast(message, {
    // Long enough to undo; without it, not in the way of the page.
    duration: undo === null ? 4_000 : 10_000,
    ...(undo === null
      ? {}
      : {
          action: {
            label: t("undo"),
            onClick: () => void attempt(() => undoChange(undo, onUndone)),
          },
        }),
  });
}

/** Changes the library; `message` is shown, with an undo, only when something changed. */
export async function runCommand(command: Command, message?: string): Promise<boolean> {
  const answer = await attempt(() => messaging.sendMessage("library.run", command));
  if (answer && answer.undo !== null && message) {
    announce(message, answer.undo);
  }
  return answer !== undefined;
}

/** Resumes a work in this tab, or in a new one. */
export async function openWork(workId: string, newTab: boolean): Promise<void> {
  await attempt(async () => {
    const own = newTab ? undefined : (await browser.tabs.getCurrent())?.id;
    const opened = await messaging.sendMessage("nav.openWork", {
      workId,
      newTab,
      ...(own === undefined ? {} : { tabId: own }),
    });
    if (!opened) {
      toast.error(t("toastNoAddress"));
    }
  });
}
