import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";

const NONE = "--";
const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour));
const MINUTES = Array.from({ length: 12 }, (_, step) => pad(step * 5));

/**
 * 24-hour "HH:mm" picker. A native `<input type="time">` follows the browser's locale, so it
 * shows AM/PM on an English browser and the page cannot change it.
 */
export function TimeSelect({
  id,
  label,
  value,
  onChange,
}: {
  id?: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [hour = NONE, minute = "00"] = value?.split(":") ?? [];
  // A time saved before may not fall on a 5-minute step: keep it selectable.
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();
  return (
    <div className="flex items-center gap-1">
      <Select
        value={hour}
        onValueChange={(next) => onChange(next === NONE ? null : `${next}:${minute}`)}
      >
        <SelectTrigger id={id} aria-label={`${label} (HH)`} className="w-18">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {[NONE, ...HOURS].map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span aria-hidden="true">:</span>
      <Select
        value={minute}
        disabled={value === null}
        onValueChange={(next) => onChange(`${hour}:${next}`)}
      >
        <SelectTrigger aria-label={`${label} (mm)`} className="w-18">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {minutes.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
