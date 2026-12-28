import { type KeyboardEvent, useEffect, useRef, useState } from "react";

/**
 * Text of a field that is saved when it is left, with Enter, or when the page closes. Escape goes
 * back to the saved text. `check` returns what is wrong; `save`, false when it did not work.
 */
export function useDraft({
  saved,
  check,
  save,
}: {
  saved: string;
  check?: ((text: string) => string | null) | undefined;
  save: (text: string) => Promise<boolean>;
}) {
  /** null when the saved text is displayed. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef<string | null>(null);

  const reset = () => {
    setDraft(null);
    setError(null);
  };
  const commit = async () => {
    if (draft === null || saving.current === draft) {
      return;
    }
    if (draft.trim() === saved.trim()) {
      reset();
      return;
    }
    const wrong = check?.(draft) ?? null;
    setError(wrong);
    if (wrong !== null) {
      return;
    }
    saving.current = draft;
    const done = await save(draft.trim());
    saving.current = null;
    if (done) {
      // Unless the user went on typing meanwhile.
      setDraft((current) => (current === draft ? null : current));
    }
  };

  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const flush = () => void latest.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  return {
    error,
    field: {
      value: draft ?? saved,
      onChange: (event: { target: { value: string } }) => {
        setDraft(event.target.value);
        setError(null);
      },
      onBlur: () => void commit(),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (event.key === "Escape") {
          reset();
        } else if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          !(event.target instanceof HTMLTextAreaElement)
        ) {
          void commit();
        }
      },
    },
  };
}
