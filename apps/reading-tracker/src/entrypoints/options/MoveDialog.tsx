import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { useMemo, useState } from "react";
import { plural, t } from "@/lib/i18n";
import { listName, type ReadingList } from "@/lib/lists";
import type { Library } from "@/lib/model";
import { sitesOfMove } from "@/lib/move";
import { messaging } from "@/lib/protocol";
import { announce, attempt } from "./actions";
import { useOpenList } from "./list-context";

const names = (sites: readonly { name: string }[]) => sites.map((site) => site.name).join(", ");

/** What a move changes for the sites of the list, before doing it. */
export function MoveDialog({
  library,
  ids,
  to,
  onClose,
}: {
  library: Library;
  ids: string[];
  to: ReadingList;
  onClose: (moved: boolean) => void;
}) {
  const { listId, name } = useOpenList();
  const [busy, setBusy] = useState(false);
  const { leaving, staying } = useMemo(() => sitesOfMove(library, ids), [library, ids]);
  const target = listName(to);
  const count = [String(ids.length), target];

  const move = async () => {
    setBusy(true);
    const answer = await attempt(() =>
      messaging.sendMessage("list.move", { from: listId, to: to.id, workIds: ids }),
    );
    setBusy(false);
    if (answer) {
      announce(plural(ids.length, t("movedOne", count), t("movedMany", count)), answer.undo);
      onClose(true);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose(false)}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {plural(ids.length, t("moveAskOne", count), t("moveAskMany", count))}
          </DialogTitle>
          <DialogDescription>{t("moveKept")}</DialogDescription>
        </DialogHeader>
        {leaving.length > 0 && (
          <p className="rounded-md bg-muted p-3 text-sm">
            {t("moveLeaving", [names(leaving), name ?? ""])}
          </p>
        )}
        {staying.length > 0 && (
          <p className="rounded-md bg-muted p-3 text-sm">
            {t("moveStaying", [names(staying), name ?? ""])}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onClose(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={busy} onClick={() => void move()}>
            {t("move")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
