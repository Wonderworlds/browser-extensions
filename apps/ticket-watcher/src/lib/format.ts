/** Locale-aware durations for the UI, built on Intl (no hand-written units). */

function unit(locale: string, value: number, name: "second" | "minute" | "hour"): string {
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: name,
    unitDisplay: "short",
    maximumFractionDigits: name === "second" && value < 10 ? 1 : 0,
  }).format(value);
}

/** 5300 → "5.3 sec", 72000 → "1 min 12 sec", 4000000 → "1 hr 6 min" (in `locale`). */
export function formatDuration(ms: number, locale: string): string {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 60) {
    return unit(
      locale,
      seconds < 10 ? Math.round(seconds * 10) / 10 : Math.round(seconds),
      "second",
    );
  }
  const total = Math.round(seconds);
  if (total < 3600) {
    const rest = total % 60;
    const minutes = unit(locale, Math.floor(total / 60), "minute");
    return rest === 0 ? minutes : `${minutes} ${unit(locale, rest, "second")}`;
  }
  const minutes = Math.floor((total % 3600) / 60);
  const hours = unit(locale, Math.floor(total / 3600), "hour");
  return minutes === 0 ? hours : `${hours} ${unit(locale, minutes, "minute")}`;
}

/** 11.04 → "11", 1.46 → "1.5" (in `locale`). */
export function formatRatio(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: ratio >= 10 ? 0 : 1 }).format(
    ratio,
  );
}
