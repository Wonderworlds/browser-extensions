import { Label } from "@repo/ui/components/label";
import { Textarea } from "@repo/ui/components/textarea";
import { useEffect, useId, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { usePanel } from "../lib/use-panel";

const PAUSE = 800;
const MAX = 2_000;

/** Saved after a pause, when the field is left and when the panel closes. */
export function NoteField({ workId, note }: { workId: string; note: string }) {
  const { actions } = usePanel();
  const id = useId();
  /** Text not saved yet; null when the stored note is displayed. */
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = () => {
    if (draft === null) {
      return;
    }
    if (draft === note) {
      setDraft(null);
      return;
    }
    void actions.run({ type: "editWork", id: workId, patch: { note: draft } }).then(() => {
      setSaved(true);
    });
  };
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });

  // The stored note has caught up with the text: follow it again.
  useEffect(() => {
    setDraft((text) => (text === note ? null : text));
  }, [note]);

  useEffect(() => {
    if (draft === null) {
      return;
    }
    const timer = setTimeout(() => latest.current(), PAUSE);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    const flush = () => latest.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{t("sheetNote")}</Label>
        <span role="status" className="text-muted-foreground text-xs">
          {saved && draft === null ? t("sheetNoteSaved") : ""}
        </span>
      </div>
      <Textarea
        id={id}
        value={draft ?? note}
        maxLength={MAX}
        placeholder={t("sheetNotePlaceholder")}
        className="text-sm"
        onChange={(event) => {
          setDraft(event.target.value);
          setSaved(false);
        }}
        onBlur={save}
      />
    </div>
  );
}
