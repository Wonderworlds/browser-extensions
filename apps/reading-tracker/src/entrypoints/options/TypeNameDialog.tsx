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
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import { typeNameSchema, type WorkType } from "@/lib/model";
import { isTypeTaken } from "@/lib/work-types";
import { runCommand } from "./actions";

/** Adds a type, or renames `type`. */
export function TypeNameDialog({
  types,
  type,
  onClose,
  onAdded,
}: {
  types: readonly WorkType[];
  type: WorkType | null;
  onClose: () => void;
  onAdded?: (id: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState(type?.name ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const parsed = typeNameSchema.safeParse(text);
    if (!parsed.success) {
      setError(t("typeNameEmpty"));
      return;
    }
    const name = parsed.data;
    if (isTypeTaken(types, name, type?.id)) {
      setError(t("typeNameTaken"));
      return;
    }
    const typeId = type?.id ?? crypto.randomUUID();
    const done = type
      ? await runCommand({ type: "renameType", id: typeId, name }, t("typeRenamed"))
      : await runCommand({ type: "addType", id: typeId, name }, t("typeAdded", name));
    if (done) {
      onClose();
      if (!type) {
        onAdded?.(typeId);
      }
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
            <DialogTitle>{type ? t("typeRenameOne", type.name) : t("typeAdd")}</DialogTitle>
            <DialogDescription>{t("typeNameText")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id}>{t("typeName")}</Label>
            <Input
              id={id}
              value={text}
              maxLength={40}
              autoComplete="off"
              placeholder={t("typeNameHint")}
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit">{type ? t("typeRename") : t("toastAdd")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
