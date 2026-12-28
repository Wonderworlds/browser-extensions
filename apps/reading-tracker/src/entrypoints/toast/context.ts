import { createContext, useContext } from "react";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import type { PickTarget, TabState } from "@/lib/tab-state";

/** Text of an error to display, or nothing when the action worked. */
type Outcome = Promise<string | undefined>;

export interface ToastContextValue {
  state: TabState;
  library: Library;
  /** The toast only informs: it closes by itself. */
  information: boolean;
  busy: boolean;
  error: string | null;
  /** Runs an action of a button. Called synchronously: a permission request keeps the click. */
  run: (action: () => Outcome) => void;
  close: () => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) {
    throw new Error("useToast must be used inside a toast");
  }
  return value;
}

export async function closeToast(): Promise<undefined> {
  await messaging.sendMessage("toast.show", { toast: null });
}

/** Undoes what the toast announces, then closes it. */
export async function undoAndClose(undo: string): Outcome {
  if (!(await messaging.sendMessage("library.undo", { undo }))) {
    return t("toastTooLate");
  }
  return closeToast();
}

export async function pickInPage(target: PickTarget): Outcome {
  return (await messaging.sendMessage("page.pick", { target })) ? undefined : t("toastFailed");
}
