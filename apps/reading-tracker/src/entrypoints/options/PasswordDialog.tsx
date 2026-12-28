import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { t } from "@/lib/i18n";
import { isProtected, listName, type ReadingList } from "@/lib/lists";
import { messaging } from "@/lib/protocol";
import { announce, attempt } from "./actions";

/** Left empty, it removes the password: only for someone who knows the current one. */
function problemOf(password: string, again: string, canBeEmpty: boolean): string | null {
  if (password !== again) {
    return t("passwordDifferent");
  }
  return password === "" && !canBeEmpty ? t("passwordChoose") : null;
}

/** Protects a list, or changes or removes its password. */
export function PasswordDialog({ list, onClose }: { list: ReadingList; onClose: () => void }) {
  const [forgotten, setForgotten] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = listName(list);
  const known = isProtected(list);
  const asksCurrent = known && !forgotten;

  const submit = async () => {
    const problems = {
      current: asksCurrent && current === "" ? t("passwordEmpty") : null,
      password: problemOf(password, again, asksCurrent),
    };
    setCurrentError(problems.current);
    setError(problems.password);
    if (problems.current ?? problems.password) {
      return;
    }
    setBusy(true);
    const accepted = await attempt(() =>
      messaging.sendMessage("list.protect", {
        listId: list.id,
        password: password || null,
        ...(asksCurrent ? { current } : { forgotten }),
      }),
    );
    setBusy(false);
    if (accepted === false) {
      setCurrentError(t("passwordWrong"));
    } else if (accepted) {
      announce(password ? t("listProtected", name) : t("listUnprotected", name), null);
      onClose();
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent showCloseButton={false}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t(known ? "passwordOf" : "listProtectOne", name)}</DialogTitle>
            <DialogDescription>
              {t(asksCurrent ? "passwordChangeText" : "listProtectText")}
            </DialogDescription>
          </DialogHeader>
          {asksCurrent && (
            <div className="flex flex-col gap-1">
              <PasswordField
                label={t("passwordCurrent")}
                value={current}
                error={currentError}
                onChange={(value) => {
                  setCurrent(value);
                  setCurrentError(null);
                }}
              />
              <Button
                type="button"
                variant="link"
                className="h-8 self-start px-0 text-[13px]"
                onClick={() => setForgotten(true)}
              >
                {t("passwordForgotten")}
              </Button>
            </div>
          )}
          <NewPassword
            label={t("passwordNew")}
            password={password}
            again={again}
            error={error}
            onChange={(next) => {
              setPassword(next.password);
              setAgain(next.again);
              setError(null);
            }}
          />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t(known ? "save" : "listProtect")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Typed twice, with what the password does and does not do. */
export function NewPassword({
  label,
  password,
  again,
  error,
  onChange,
}: {
  label: string;
  password: string;
  again: string;
  error: string | null;
  onChange: (next: { password: string; again: string }) => void;
}) {
  return (
    <>
      <PasswordField
        label={label}
        value={password}
        isNew
        onChange={(value) => onChange({ password: value, again })}
      />
      <PasswordField
        label={t("passwordAgain")}
        value={again}
        isNew
        error={error}
        onChange={(value) => onChange({ password, again: value })}
      />
      <p className="text-muted-foreground text-xs">{t("passwordLimits")}</p>
    </>
  );
}
