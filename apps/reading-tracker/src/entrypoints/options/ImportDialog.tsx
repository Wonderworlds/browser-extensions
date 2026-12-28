import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { Label } from "@repo/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@repo/ui/components/radio-group";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { type Backup, type ImportSummary, summarizeImport } from "@/lib/backup";
import { getLanguage, plural, t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { settings } from "@/lib/storage";
import { announce, attempt } from "./actions";
import { useOpenList } from "./list-context";

type Mode = "merge" | "replace";

/** Applies the file. The settings only follow when everything is replaced. */
async function applyBackup(listId: string, backup: Backup, mode: Mode): Promise<void> {
  const { library } = backup;
  const { undo } = await messaging.sendMessage("library.run", {
    type: "importLibrary",
    listId,
    library,
    mode,
  });
  if (mode === "replace" && backup.settings) {
    const before = await settings.getValue();
    await settings.setValue(backup.settings);
    announce(t("optImported"), undo, () => settings.setValue(before));
    return;
  }
  announce(undo === null ? t("optImportSame") : t("optImported"), undo);
}

/** What the file contains, before anything changes. */
export function ImportDialog({
  backup,
  library,
  onClose,
}: {
  backup: Backup;
  library: Library;
  onClose: (imported: boolean) => void;
}) {
  const { listId } = useOpenList();
  const [mode, setMode] = useState<Mode>("merge");
  const [busy, setBusy] = useState(false);
  const summary = useMemo(() => summarizeImport(library, backup.library), [library, backup]);
  const current = Object.keys(library.works).length;
  const exportedAt = new Date(backup.exportedAt).toLocaleString(getLanguage(), {
    dateStyle: "long",
    timeStyle: "short",
  });

  const apply = async () => {
    setBusy(true);
    const done = await attempt(async () => {
      await applyBackup(listId, backup, mode);
      return true;
    });
    setBusy(false);
    if (done) {
      onClose(true);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose(false)}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("optImportTitle")}</DialogTitle>
          <DialogDescription>{t("optImportFrom", exportedAt)}</DialogDescription>
        </DialogHeader>
        <Summary summary={summary} mode={mode} />
        <RadioGroup
          aria-label={t("optImportMode")}
          value={mode}
          onValueChange={(value) => setMode(value === "replace" ? "replace" : "merge")}
        >
          <ModeChoice value="merge" title={t("optMergeMode")} text={t("optMergeModeText")} />
          <ModeChoice value="replace" title={t("optReplaceMode")} text={t("optReplaceModeText")} />
        </RadioGroup>
        {mode === "replace" && current > 0 && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md bg-warning-muted p-3 text-sm"
          >
            <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
            {plural(
              current,
              t("optReplaceWarnOne", String(current)),
              t("optReplaceWarnMany", String(current)),
            )}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onClose(false)}>
            {t("cancel")}
          </Button>
          <Button
            variant={mode === "replace" ? "destructive" : "default"}
            disabled={busy}
            onClick={() => void apply()}
          >
            {mode === "replace" ? t("optReplaceNow") : t("optImport")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ summary, mode }: { summary: ImportSummary; mode: Mode }) {
  const lines = [
    [t("optSumWorks"), summary.works],
    ...(mode === "merge"
      ? ([
          [t("optSumAdded"), summary.added],
          [t("optSumUpdated"), summary.updated],
        ] as const)
      : []),
    [t("optSumSites"), summary.sites],
  ] as const;
  return (
    <dl className="grid gap-1 rounded-lg border p-3 text-sm">
      {lines.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ModeChoice({ value, title, text }: { value: Mode; title: string; text: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <RadioGroupItem id={id} value={value} aria-describedby={`${id}-text`} className="mt-0.5" />
      <div>
        <Label htmlFor={id} className="leading-normal">
          {title}
        </Label>
        <p id={`${id}-text`} className="text-muted-foreground text-xs">
          {text}
        </p>
      </div>
    </div>
  );
}
