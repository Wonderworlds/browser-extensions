import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@repo/ui/components/dialog";
import { LockIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ListMenu } from "@/components/ListMenu";
import { UnlockForm } from "@/components/UnlockForm";
import { t } from "@/lib/i18n";
import { isProtected, listName, listsItem, MAIN_LIST, type ReadingList } from "@/lib/lists";
import { messaging } from "@/lib/protocol";
import { attempt } from "./actions";

const open = (listId: string, password?: string) => {
  toast.dismiss(); // A message may name a work of the list left.
  return attempt(() =>
    messaging.sendMessage("list.choose", {
      listId,
      ...(password === undefined ? {} : { password }),
    }),
  );
};

/** The list of the window, first in the navigation: another one is chosen, or it is locked. */
export function ListChoice({ listId }: { listId: string }) {
  const [lists] = useStorageItem(listsItem);
  const [asked, setAsked] = useState<ReadingList | null>(null);
  const current = lists.find((list) => list.id === listId);
  return (
    <div className="flex min-w-0 max-w-72 shrink-0 items-center gap-2">
      <ListMenu
        listId={listId}
        onChoose={(list) => (isProtected(list) ? setAsked(list) : void open(list.id))}
        onManage={() => {
          location.hash = "settings";
        }}
      />
      {current && isProtected(current) && (
        <Button variant="outline" size="sm" onClick={() => void open(MAIN_LIST)}>
          <LockIcon />
          {t("listLock")}
        </Button>
      )}
      {asked && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setAsked(null)}>
          <DialogContent showCloseButton={false} aria-describedby={undefined}>
            <DialogTitle className="sr-only">{t("listOpenAsk", listName(asked))}</DialogTitle>
            <UnlockForm
              list={asked}
              onOpen={async (password) => {
                const opened = await open(asked.id, password);
                if (opened) {
                  setAsked(null);
                }
                return opened;
              }}
              onReset={(password) =>
                attempt(() =>
                  messaging.sendMessage("list.protect", {
                    listId: asked.id,
                    password,
                    forgotten: true,
                  }),
                )
              }
              onCancel={() => setAsked(null)}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
