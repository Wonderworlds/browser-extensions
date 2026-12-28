import { StarIcon } from "lucide-react";
import { useId } from "react";
import { getLanguage, t } from "@/lib/i18n";
import { MAX_RATING } from "@/lib/model";

const STARS = Array.from({ length: MAX_RATING }, (_, index) => index + 1);

/** "4,5" in French, "4.5" in English. */
export const ratingNumber = (rating: number): string => rating.toLocaleString(getLanguage());

export const ratingText = (rating: number | null): string =>
  rating === null ? t("ratingNone") : t("ratingValue", ratingNumber(rating));

/** Five stars, by half. The arrow keys move; Delete, or a click on the current rating, removes it. */
export function StarRating({
  rating,
  labelledBy,
  onChange,
}: {
  rating: number | null;
  labelledBy: string;
  onChange: (rating: number | null) => void;
}) {
  const name = useId();
  const half = (value: number, side: string) => (
    <input
      type="radio"
      name={name}
      value={value}
      checked={rating === value}
      aria-label={ratingText(value)}
      title={ratingText(value)}
      className={`absolute inset-y-0 z-10 m-0 h-full w-1/2 cursor-pointer appearance-none opacity-0 ${side}`}
      onChange={() => onChange(value)}
      onClick={() => {
        if (rating === value) {
          onChange(null);
        }
      }}
      // The space bar does nothing on a radio already chosen.
      onKeyDown={(event) => {
        if (event.key === "Delete" || event.key === "Backspace") {
          onChange(null);
        }
      }}
    />
  );
  return (
    <fieldset aria-labelledby={labelledBy} className="-ml-1 flex">
      {STARS.map((star) => (
        <span
          key={star}
          className="relative block size-9 rounded-md has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
        >
          <StarIcon
            aria-hidden="true"
            className="absolute inset-1 size-7 fill-muted-foreground/30 text-transparent"
          />
          <Filled part={Math.min(1, Math.max(0, (rating ?? 0) - star + 1))} />
          {half(star - 0.5, "left-0")}
          {half(star, "right-0")}
        </span>
      ))}
    </fieldset>
  );
}

function Filled({ part }: { part: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-y-1 left-1 overflow-hidden"
      style={{ width: `${part * 1.75}rem` }}
    >
      <StarIcon className="size-7 fill-rating text-transparent" />
    </span>
  );
}
