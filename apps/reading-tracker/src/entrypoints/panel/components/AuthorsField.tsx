import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { FormControl, FormField, FormItem, FormLabel } from "@repo/ui/components/form";
import { Input } from "@repo/ui/components/input";
import { XIcon } from "lucide-react";
import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { t } from "@/lib/i18n";
import { MAX_AUTHORS } from "@/lib/model";
import { fold } from "@/lib/text";
import type { WorkFormValues } from "../lib/work-form";

/** Authors of a work, one label per name. A name being typed is added when the field is left. */
export function AuthorsField({ form }: { form: UseFormReturn<WorkFormValues> }) {
  const [text, setText] = useState("");
  return (
    <FormField
      control={form.control}
      name="authors"
      render={({ field }) => {
        const names = field.value ?? [];
        const add = () => {
          const name = text.replace(/\s+/g, " ").trim();
          if (name && !names.some((known) => fold(known) === fold(name))) {
            field.onChange([...names, name]);
          }
          setText("");
        };
        return (
          <FormItem className="min-w-0 content-start">
            <FormLabel>{t("formAuthors")}</FormLabel>
            {names.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {names.map((name) => (
                  <li key={name} className="min-w-0">
                    <Badge variant="secondary" className="max-w-full py-1 pr-1 pl-2.5">
                      <span className="truncate">{name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="size-5 rounded-full"
                        aria-label={t("formAuthorRemove", [name])}
                        onClick={() => field.onChange(names.filter((other) => other !== name))}
                      >
                        <XIcon />
                      </Button>
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <FormControl>
              <Input
                autoComplete="off"
                className="text-sm"
                maxLength={100}
                placeholder={t("formAuthorAdd")}
                disabled={names.length >= MAX_AUTHORS}
                name={field.name}
                ref={field.ref}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  // Enter adds the name; with nothing typed, it sends the form as elsewhere.
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && text.trim()) {
                    event.preventDefault();
                    add();
                  }
                }}
                onBlur={() => {
                  add();
                  field.onBlur();
                }}
              />
            </FormControl>
          </FormItem>
        );
      }}
    />
  );
}
