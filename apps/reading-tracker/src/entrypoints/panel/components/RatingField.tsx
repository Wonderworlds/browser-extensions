import { Button } from "@repo/ui/components/button";
import { XIcon } from "lucide-react";
import { useId } from "react";
import { ratingText, StarRating, useRatingDraft } from "@/components/StarRating";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { usePanel } from "../lib/use-panel";

export function RatingField({ work }: { work: Work }) {
  const { actions } = usePanel();
  const id = useId();
  const rate = (rating: number | null) =>
    actions.run({ type: "editWork", id: work.id, patch: { rating } });
  const slider = useRatingDraft(work.rating, rate);
  return (
    <div className="my-2 flex min-h-11 items-center gap-2">
      <span id={id} className="font-medium text-sm">
        {t("rating")}
      </span>
      <span role="status" className="ml-auto text-muted-foreground text-xs">
        {ratingText(slider.rating)}
      </span>
      <StarRating {...slider} labelledBy={id} size="sheet" />
      {work.rating !== null && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="-mr-2 text-muted-foreground"
          aria-label={t("ratingClear")}
          title={t("ratingClear")}
          onClick={() => void rate(null)}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
