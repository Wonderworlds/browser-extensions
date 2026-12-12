import { Button } from "@repo/ui/components/button";
import { FlaskConicalIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { blockLabel, errorLabel, reasonLabel } from "@/lib/labels";
import type { AvailabilityState, WatchSpec } from "@/lib/model";
import { type CheckResult, messaging } from "@/lib/protocol";

function stateLabel(state: AvailabilityState): string {
  switch (state) {
    case "available":
      return t("state_available");
    case "unavailable":
      return t("state_unavailable");
    case "unknown":
      return t("state_unknown");
  }
}

const TONE: Record<AvailabilityState, string> = {
  available: "bg-success-muted text-success",
  unavailable: "bg-muted text-muted-foreground",
  unknown: "bg-warning-muted text-warning",
};

/** Runs the draft condition once on the watched tab and shows what it would decide. */
export function TestPanel({
  watcherId,
  spec,
}: {
  watcherId: string;
  spec: () => WatchSpec | null;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckResult | null>(null);

  const run = async () => {
    const draft = spec();
    if (!draft) {
      toast.error(t("invalidForm"));
      return;
    }
    setBusy(true);
    try {
      setOutcome(await messaging.sendMessage("testSpec", { id: watcherId, spec: draft }));
    } catch (error) {
      setOutcome(null);
      toast.error(errorLabel(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  };

  const { availability, blocked } = outcome ?? { availability: null, blocked: null };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" disabled={busy} onClick={() => void run()}>
        <FlaskConicalIcon />
        {t("testRun")}
      </Button>
      {availability && (
        <p
          role="status"
          className={`min-w-0 flex-1 rounded-md px-2 py-1.5 text-sm ${TONE[blocked ? "unknown" : availability.state]}`}
        >
          {blocked
            ? t("testBlocked", [blockLabel(blocked)])
            : `${t("testNow", [stateLabel(availability.state)])} — ${reasonLabel(availability.reason, availability.detail)}`}
        </p>
      )}
    </div>
  );
}
