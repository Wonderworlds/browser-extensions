import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import type { Site } from "@/lib/model";
import { parseAddress } from "./sites";

/** Address of a site. `onSubmit` runs in the user's click, so it can ask for a permission. */
export function AddressForm({
  label,
  action,
  sites,
  onSubmit,
}: {
  label: string;
  action: string;
  sites: readonly Site[];
  /** false keeps the typed address. */
  onSubmit: (origin: string) => Promise<boolean>;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = parseAddress(text, sites);
    if (!parsed.ok) {
      setError(parsed.error === "known" ? t("optKnownAddress", parsed.host) : t("optBadAddress"));
      return;
    }
    void onSubmit(parsed.origin).then((done) => done && setText(""));
  };
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Label htmlFor={id} className="text-[13px]">
        {label}
      </Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://…"
          className="text-sm"
          value={text}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        <Button type="submit">{action}</Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </form>
  );
}
