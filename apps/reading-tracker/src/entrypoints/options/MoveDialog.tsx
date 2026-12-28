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
import { PasswordField } from "@/components/PasswordField";
import { plural, t } from "@/lib/i18n";
import { isProtected, listName, type ReadingList } from "@/lib/lists";
import type { Library } from "@/lib/model";
import { separatedVersions, sitesOfMove } from "@/lib/move";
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
  const separated = useMemo(() => separatedVersions(library, ids), [library, ids]);
  const target = listName(to);
  const count = [String(ids.length), target];

  const locked = isProtected(to);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const move = async () => {
    if (locked && password === "") {
      setError(t("passwordEmpty"));
      return;
    }
    setBusy(true);
    const answer = await attempt(() =>
      messaging.sendMessage("list.move", {
        from: listId,
        to: to.id,
        workIds: ids,
        ...(locked ? { password } : {}),
      }),
    );
    setBusy(false);
    if (answer?.refused) {
      setError(t("passwordWrong"));
    } else if (answer) {
      announce(plural(ids.length, t("movedOne", count), t("movedMany", count)), answer.undo);
      onClose(true);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose(false)}>
      <DialogContent showCloseButton={false}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void move();
          }}
        >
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
          {separated.length > 0 && (
            <p className="rounded-md bg-muted p-3 text-sm">
              {t("moveVersions", names(separated.map((work) => ({ name: work.title }))))}
            </p>
          )}
          {locked && (
            <PasswordField
              label={t("passwordOf", target)}
              value={password}
              error={error}
              onChange={(value) => {
                setPassword(value);
                setError(null);
              }}
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onClose(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("move")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
