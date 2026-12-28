import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { useId } from "react";

export function PasswordField({
  label,
  value,
  onChange,
  error = null,
  isNew = false,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  /** A password being chosen, not one being asked. */
  isNew?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        value={value}
        maxLength={200}
        autoFocus={autoFocus}
        autoComplete={isNew ? "new-password" : "off"}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
