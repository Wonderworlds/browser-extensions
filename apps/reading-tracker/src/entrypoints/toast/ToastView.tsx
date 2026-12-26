import { createLogger } from "@repo/extension-kit/logger";
import { useCallback, useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import type { TabState, Toast } from "@/lib/tab-state";
import { closeToast, ToastContext, type ToastContextValue } from "./context";
import { isInformation } from "./facts";
import { ToastContent } from "./registry";
import { useAutoClose } from "./use-frame";

const log = createLogger("toast");

/** One toast, from its display to its answer. Must be given a new `key` for each toast. */
export function ToastView({
  toast,
  state,
  library,
}: {
  toast: Toast;
  state: TabState;
  library: Library;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback<ToastContextValue["run"]>((action) => {
    setBusy(true);
    setError(null);
    action()
      .then((problem) => setError(problem ?? null))
      .catch((reason: unknown) => {
        log.error("Action failed", reason);
        setError(t("toastFailed"));
      })
      .finally(() => {
        setBusy(false);
      });
  }, []);
  const close = useCallback(() => run(closeToast), [run]);

  const information = isInformation(toast);
  const pause = useAutoClose(information && !busy, close);

  const context = useMemo<ToastContextValue>(
    () => ({ state, library, information, busy, error, run, close }),
    [state, library, information, busy, error, run, close],
  );
  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: pauses the timer, Escape closes
    // biome-ignore lint/a11y/noStaticElementInteractions: same
    <div
      {...pause}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
        }
      }}
    >
      <ToastContext value={context}>
        <ToastContent toast={toast} />
      </ToastContext>
    </div>
  );
}
