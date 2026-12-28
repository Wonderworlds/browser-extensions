import { Button } from "@repo/ui/components/button";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import { pageItems } from "./library-view";

/** `page` starts from 0. */
export function Pager({
  page,
  last,
  start,
  count,
  total,
  onPage,
}: {
  page: number;
  /** The last page. */
  last: number;
  /** Works before this page, on it, and on all of them. */
  start: number;
  count: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const range = [start + 1, start + count, total].map(String);
  return (
    <footer className="flex min-h-13 items-center gap-3 border-t text-muted-foreground text-sm">
      <p role="status">{total > 0 ? t("optRange", range) : t("optWorksNone")}</p>
      <nav aria-label={t("optPages")} className="ml-auto flex items-center gap-1">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("optPagePrevious")}
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        {pageItems(page, last).map((item, at) =>
          item === null ? (
            <span key={at === 1 ? "before" : "after"} aria-hidden="true" className="px-1">
              …
            </span>
          ) : (
            <Button
              key={item}
              variant={item === page ? "secondary" : "ghost"}
              size="sm"
              className="min-w-8 px-2 tabular-nums"
              aria-label={t("optPage", String(item + 1))}
              aria-current={item === page ? "page" : undefined}
              onClick={() => onPage(item)}
            >
              {item + 1}
            </Button>
          ),
        )}
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("optPageNext")}
          disabled={page === last}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </nav>
    </footer>
  );
}
