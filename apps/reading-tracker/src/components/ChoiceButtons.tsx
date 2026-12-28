import { Button } from "@repo/ui/components/button";

/** A few choices, all in sight; exactly one is taken. */
export function ChoiceButtons<T extends string | null>({
  label,
  options,
  value,
  onChoose,
}: {
  label: string;
  options: readonly (readonly [value: T, label: string])[];
  value: T;
  onChoose: (value: T) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([option, text]) => (
        <Button
          key={option ?? ""}
          variant={option === value ? "default" : "outline"}
          size="sm"
          aria-pressed={option === value}
          className="max-w-full rounded-full"
          onClick={() => onChoose(option)}
        >
          <span className="truncate">{text}</span>
        </Button>
      ))}
    </div>
  );
}
