import { Button } from "@repo/ui/components/button";
import { useId } from "react";
import { ratingText, StarRating } from "@/components/StarRating";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { usePanel } from "../lib/use-panel";

export function RatingField({ work }: { work: Work }) {
  const { actions } = usePanel();
  const id = useId();
  const rate = (rating: number | null) =>
    void actions.run({ type: "editWork", id: work.id, patch: { rating } });
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span id={id} className="font-medium text-sm">
          {t("rating")}
        </span>
        <span role="status" className="text-muted-foreground text-xs">
          {ratingText(work.rating)}
        </span>
      </div>
      <div className="flex min-h-9 items-center justify-between gap-2">
        <StarRating rating={work.rating} labelledBy={id} onChange={rate} />
        {work.rating !== null && (
          <Button variant="ghost" size="sm" onClick={() => rate(null)}>
            {t("ratingClear")}
          </Button>
        )}
      </div>
    </div>
  );
}
