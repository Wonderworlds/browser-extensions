import { Button } from "@repo/ui/components/button";
import { LockIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { t } from "@/lib/i18n";
import { listName, type ReadingList } from "@/lib/lists";
import { PasswordField } from "./PasswordField";

/** false: wrong password. undefined: it failed, and the user was told. */
type Answer = Promise<boolean | undefined>;

/** Asks for the password of a list to open it in this window, or replaces a forgotten one. */
export function UnlockForm({
  list,
  onOpen,
  onReset,
  onCancel,
}: {
  list: ReadingList;
  onOpen: (password: string) => Answer;
  /** Replaces the password, without the former one. */
  onReset: (password: string) => Answer;
  onCancel: () => void;
}) {
  const [forgotten, setForgotten] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const switchTo = (next: boolean) => {
    setForgotten(next);
    setPassword("");
    setAgain("");
    setError(null);
  };
  const type = (change: (value: string) => void) => (value: string) => {
    change(value);
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password === "") {
      setError(t(forgotten ? "passwordChoose" : "passwordEmpty"));
      return;
    }
    if (forgotten && password !== again) {
      setError(t("passwordDifferent"));
      return;
    }
    setBusy(true);
    if (forgotten && !(await onReset(password))) {
      setBusy(false);
      return;
    }
    if ((await onOpen(password)) === false) {
      setError(t("passwordWrong"));
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-4">
      <LockIcon aria-hidden="true" className="size-7 text-muted-foreground" />
      <div className="flex flex-col gap-1.5">
        <h2 className="break-words font-semibold text-lg">
          {forgotten ? t("passwordForgottenTitle") : t("listOpenAsk", listName(list))}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t(forgotten ? "passwordForgottenText" : "listOpenText")}
        </p>
      </div>
      <form
        key={String(forgotten)}
        className="flex flex-col gap-3"
        onSubmit={(event) => void submit(event)}
      >
        <PasswordField
          label={t(forgotten ? "passwordNew" : "password")}
          value={password}
          onChange={type(setPassword)}
          error={forgotten ? null : error}
          isNew={forgotten}
          autoFocus
        />
        {forgotten && (
          <PasswordField
            label={t("passwordAgain")}
            value={again}
            onChange={type(setAgain)}
            error={error}
            isNew
          />
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {t(forgotten ? "passwordReplace" : "listOpen")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => (forgotten ? switchTo(false) : onCancel())}
          >
            {t(forgotten ? "back" : "cancel")}
          </Button>
        </div>
      </form>
      {!forgotten && (
        <Button
          variant="link"
          className="h-8 self-start px-0 text-[13px]"
          onClick={() => switchTo(true)}
        >
          {t("passwordForgotten")}
        </Button>
      )}
    </div>
  );
}
