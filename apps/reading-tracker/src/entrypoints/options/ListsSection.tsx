import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { LockIcon, PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import {
  isNameTaken,
  isProtected,
  libraryItemOf,
  listName,
  listNameSchema,
  listsItem,
  MAIN_LIST,
  MAX_LISTS,
  type ReadingList,
} from "@/lib/lists";
import { messaging } from "@/lib/protocol";
import { announce, attempt } from "./actions";
import { NewPassword, PasswordDialog } from "./PasswordDialog";
import { Box, Line, Section } from "./Section";
import { releaseSites } from "./use-permissions";

type Asked = { kind: "create" } | { kind: "rename" | "protect" | "remove"; list: ReadingList };

function detailOf(list: ReadingList): string {
  if (list.id === MAIN_LIST) {
    return t("listDefaultText");
  }
  return t(isProtected(list) ? "listLocked" : "listNoPassword");
}

async function removeList(list: ReadingList): Promise<void> {
  const { sites } = await libraryItemOf(list.id).getValue();
  await messaging.sendMessage("list.remove", { listId: list.id });
  announce(t("listRemoved", listName(list)), null);
  await releaseSites(sites);
}

export function ListsSection() {
  const [lists] = useStorageItem(listsItem);
  const [asked, setAsked] = useState<Asked | null>(null);
  const close = () => setAsked(null);
  return (
    <Section title={t("lists")}>
      <p className="text-muted-foreground text-sm">{t("listsText")}</p>
      <Box>
        {lists.map((list) => {
          const name = listName(list);
          return (
            <Line key={list.id} title={name} text={detailOf(list)}>
              <div className="flex flex-wrap items-center gap-2">
                {isProtected(list) && (
                  <LockIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                )}
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t("listRenameOne", name)}
                  onClick={() => setAsked({ kind: "rename", list })}
                >
                  {t("listRename")}
                </Button>
                {list.id !== MAIN_LIST && (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t(isProtected(list) ? "passwordOf" : "listProtectOne", name)}
                    onClick={() => setAsked({ kind: "protect", list })}
                  >
                    {t(isProtected(list) ? "password" : "listProtect")}
                  </Button>
                )}
                {list.id !== MAIN_LIST && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    aria-label={t("listRemoveOne", name)}
                    onClick={() => setAsked({ kind: "remove", list })}
                  >
                    {t("listRemove")}
                  </Button>
                )}
              </div>
            </Line>
          );
        })}
      </Box>
      <Button
        size="sm"
        className="self-start"
        disabled={lists.length >= MAX_LISTS}
        onClick={() => setAsked({ kind: "create" })}
      >
        <PlusIcon />
        {t("listNew")}
      </Button>
      {asked?.kind === "protect" && <PasswordDialog list={asked.list} onClose={close} />}
      {asked?.kind === "remove" && <RemoveDialog list={asked.list} onClose={close} />}
      {(asked?.kind === "create" || asked?.kind === "rename") && (
        <NameDialog
          lists={lists}
          list={asked.kind === "rename" ? asked.list : null}
          onClose={close}
        />
      )}
    </Section>
  );
}

/** Creates a list, or renames `list`. */
function NameDialog({
  lists,
  list,
  onClose,
}: {
  lists: readonly ReadingList[];
  list: ReadingList | null;
  onClose: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(list ? listName(list) : "");
  const [error, setError] = useState<string | null>(null);

  const [password, setPassword] = useState({ password: "", again: "" });
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const submit = async () => {
    const name = listNameSchema.safeParse(text);
    if (!name.success) {
      setError(t("listNameEmpty"));
      return;
    }
    if (isNameTaken(lists, name.data, list?.id)) {
      setError(t("listNameTaken"));
      return;
    }
    if (password.password !== password.again) {
      setPasswordError(t("passwordDifferent"));
      return;
    }
    const done = await attempt(async () => {
      if (list) {
        await messaging.sendMessage("list.rename", { listId: list.id, name: name.data });
      } else {
        await messaging.sendMessage("list.create", {
          name: name.data,
          ...(password.password ? { password: password.password } : {}),
        });
      }
      return true;
    });
    if (done) {
      announce(list ? t("listRenamed") : t("listCreated", name.data), null);
      onClose();
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{list ? t("listRenameOne", listName(list)) : t("listNew")}</DialogTitle>
            <DialogDescription>{t("listNameText")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id}>{t("listName")}</Label>
            <Input
              id={id}
              value={text}
              maxLength={60}
              autoComplete="off"
              aria-invalid={error !== null}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
            />
            {error && (
              <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
                {error}
              </p>
            )}
          </div>
          {!list && (
            <NewPassword
              label={t("passwordOptional")}
              {...password}
              error={passwordError}
              onChange={(next) => {
                setPassword(next);
                setPasswordError(null);
              }}
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit">{list ? t("listRename") : t("listCreate")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ list, onClose }: { list: ReadingList; onClose: () => void }) {
  const name = listName(list);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("listRemoveAsk", name)}</DialogTitle>
          <DialogDescription>{t("listRemoveText")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onClose();
              void attempt(() => removeList(list));
            }}
          >
            {t("listRemove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
