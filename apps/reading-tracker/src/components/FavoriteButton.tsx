import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { HeartIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";

/** Heart that adds a work to the favorites, or removes it. */
export function FavoriteButton({
  work,
  onChange,
}: {
  work: Pick<Work, "title" | "favorite">;
  onChange: (favorite: boolean) => void;
}) {
  const label = t(work.favorite ? "favoriteRemove" : "favoriteAdd", work.title);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="shrink-0"
      aria-label={label}
      title={label}
      onClick={() => onChange(!work.favorite)}
    >
      <HeartIcon
        className={cn(work.favorite ? "fill-favorite text-favorite" : "text-muted-foreground")}
      />
    </Button>
  );
}

/** Shows only the favorites. */
export function FavoritesFilter({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Button
      variant="outline"
      aria-pressed={on}
      className="aria-pressed:border-favorite aria-pressed:bg-favorite/10"
      onClick={() => onChange(!on)}
    >
      <HeartIcon className={on ? "fill-favorite text-favorite" : "text-muted-foreground"} />
      {t("favorites")}
    </Button>
  );
}
