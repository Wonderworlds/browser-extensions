import { Button } from "@repo/ui/components/button";
import { type ChangeEvent, useRef, useState } from "react";
import {
  type Backup,
  type BackupError,
  backupFileName,
  createBackup,
  type ParsedBackup,
  readBackup,
} from "@/lib/backup";
import { t } from "@/lib/i18n";
import { libraryItemOf } from "@/lib/lists";
import type { Library, Site } from "@/lib/model";
import { settings } from "@/lib/storage";
import { attempt } from "./actions";
import { BlockedSites } from "./BlockedSites";
import { ImportDialog } from "./ImportDialog";
import { useOpenList } from "./list-context";
import { Box, Line, Section } from "./Section";

const ERRORS = {
  tooLarge: "optErrTooLarge",
  notJson: "optErrOther",
  otherFile: "optErrOther",
  newerVersion: "optErrNewer",
  damaged: "optErrDamaged",
} as const satisfies Record<BackupError, string>;

/** A link to a Blob: no `downloads` permission is needed. */
function download(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Not at once: the browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function exportList(listId: string): Promise<void> {
  const now = new Date();
  const [library, preferences] = await Promise.all([
    libraryItemOf(listId).getValue(),
    settings.getValue(),
  ]);
  download(backupFileName(now), JSON.stringify(createBackup(library, preferences, now)));
}

export function DataSection({ library, blocked }: { library: Library; blocked: readonly Site[] }) {
  const { listId, name } = useOpenList();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [imported, setImported] = useState(false);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const field = event.target;
    const file = field.files?.[0];
    setError(null);
    if (!file) {
      return;
    }
    let parsed: ParsedBackup;
    try {
      parsed = await readBackup(file);
    } catch {
      setError(t("optErrRead"));
      return;
    } finally {
      field.value = ""; // The same file can be chosen again.
    }
    if (parsed.ok) {
      setBackup(parsed.backup);
    } else {
      setError(t(ERRORS[parsed.error]));
    }
  };
  return (
    <Section title={name ? t("optDataOf", name) : t("optData")}>
      <p className="text-muted-foreground text-sm">
        {t("optBackupHow")}
        {name && ` ${t("optBackupList")}`}
      </p>
      <Box>
        <Line title={t("optBackup")} text={t("optBackupText")}>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void attempt(() => exportList(listId))}
            >
              {t("optExport")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
              {t("optImport")}
            </Button>
            <input
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label={t("optImportFile")}
              tabIndex={-1}
              className="hidden"
              onChange={(event) => void choose(event)}
            />
          </div>
        </Line>
      </Box>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {imported && <BlockedSites sites={blocked} />}
      {backup && (
        <ImportDialog
          backup={backup}
          library={library}
          onClose={(done) => {
            setBackup(null);
            setImported(imported || done);
          }}
        />
      )}
    </Section>
  );
}
