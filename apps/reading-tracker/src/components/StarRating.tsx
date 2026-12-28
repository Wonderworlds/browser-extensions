import { cn } from "@repo/ui/lib/utils";
import { StarIcon } from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";
import { getLanguage, t } from "@/lib/i18n";
import { MAX_RATING } from "@/lib/model";

const STEP = 0.5;
const STARS = Array.from({ length: MAX_RATING }, (_, index) => index + 1);

/** "4,5" in French, "4.5" in English. */
export const ratingNumber = (rating: number): string => rating.toLocaleString(getLanguage());

export const ratingText = (rating: number | null): string =>
  rating === null ? t("ratingNone") : t("ratingValue", ratingNumber(rating));

/** The left end of the slider is not a rating: a work is rated from half a star. */
const toRating = (value: number): number | null => (value === 0 ? null : value);

/** Half star under the pointer: the star touched is filled, not the nearest one. */
function ratingAt(x: number, { left, width }: DOMRect): number | null {
  const steps = Math.ceil(((x - left) / width) * (MAX_RATING / STEP));
  return toRating(Math.min(MAX_RATING, Math.max(0, steps * STEP)));
}

const SIZES = {
  md: { slider: "-ml-1 h-9", star: "size-9 p-1" },
  sheet: { slider: "h-9", star: "size-7 p-0.5" },
  sm: { slider: "h-7", star: "size-5 p-px" },
} as const;

type Label = { label: string } | { labelledBy: string };

/**
 * Slider of five stars, by half: drag, or use the arrow keys. Its left end, or Delete, removes the
 * rating. `onChange` follows each step; `onCommit` is called once released, when it changed.
 */
export function StarRating({
  rating,
  onChange,
  onCommit,
  size = "md",
  ...name
}: {
  rating: number | null;
  onChange: (rating: number | null) => void;
  onCommit?: (rating: number | null) => void;
  size?: keyof typeof SIZES;
} & Label) {
  const input = useRef<HTMLInputElement>(null);
  /** Rating before the change in progress, and the last step reached. */
  const change = useRef<{ from: number | null; to: number | null } | null>(null);
  const [dragging, setDragging] = useState(false);

  const moveTo = (to: number | null) => {
    const from = change.current ? change.current.from : rating;
    const last = change.current ? change.current.to : rating;
    change.current = { from, to };
    if (to !== last) {
      onChange(to);
    }
  };
  const commit = () => {
    const done = change.current;
    change.current = null;
    if (done && done.to !== done.from) {
      onCommit?.(done.to);
    }
  };
  const follow = (event: PointerEvent<HTMLElement>) =>
    moveTo(ratingAt(event.clientX, event.currentTarget.getBoundingClientRect()));

  return (
    <div
      title={t("ratingHint")}
      className={cn(
        "relative flex w-fit shrink-0 cursor-pointer touch-pan-y select-none items-center rounded-md has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
        SIZES[size].slider,
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        event.preventDefault(); // No text selected while dragging.
        input.current?.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (dragging) {
          follow(event);
        }
      }}
      onPointerUp={() => {
        setDragging(false);
        commit();
      }}
      // The browser took the gesture, to scroll for example: nothing was chosen.
      onPointerCancel={() => {
        setDragging(false);
        if (change.current) {
          onChange(change.current.from);
          change.current = null;
        }
      }}
    >
      <input
        ref={input}
        type="range"
        min={0}
        max={MAX_RATING}
        step={STEP}
        value={rating ?? 0}
        aria-label={"label" in name ? name.label : undefined}
        aria-labelledby={"labelledBy" in name ? name.labelledBy : undefined}
        aria-valuetext={ratingText(rating)}
        // For the keyboard and screen readers; the pointer is followed on the stars.
        className="pointer-events-none absolute inset-0 m-0 size-full opacity-0"
        onChange={(event) => moveTo(toRating(Number(event.target.value)))}
        onKeyDown={(event) => {
          if (event.key === "Delete" || event.key === "Backspace") {
            moveTo(null);
          }
        }}
        onKeyUp={commit}
        onBlur={commit}
      />
      {STARS.map((star) => (
        <Star
          key={star}
          part={Math.min(1, Math.max(0, (rating ?? 0) - star + 1))}
          className={SIZES[size].star}
        />
      ))}
    </div>
  );
}

function Star({ part, className }: { part: number; className: string }) {
  return (
    <span aria-hidden="true" className={cn("relative block", className)}>
      <StarIcon className="size-full fill-muted-foreground/30 text-transparent" />
      <StarIcon
        className={cn("absolute inset-0 fill-rating text-transparent", className)}
        style={{ clipPath: `inset(0 ${(1 - part) * 100}% 0 0)` }}
      />
    </span>
  );
}

/** Shows each step of the slider, and saves only the rating on which it is released. */
export function useRatingDraft(saved: number | null, save: (rating: number | null) => unknown) {
  const [draft, setDraft] = useState<{ rating: number | null } | null>(null);
  return {
    rating: draft ? draft.rating : saved,
    onChange: (rating: number | null) => setDraft({ rating }),
    onCommit: async (rating: number | null) => {
      const own = { rating };
      setDraft(own);
      await save(rating);
      // Another change may have started meanwhile.
      setDraft((current) => (current === own ? null : current));
    },
  };
}
