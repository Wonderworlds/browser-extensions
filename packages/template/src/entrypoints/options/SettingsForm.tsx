import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@repo/ui/components/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@repo/ui/components/form";
import { Input } from "@repo/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Switch } from "@repo/ui/components/switch";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { type Settings, settingsSchema } from "@/lib/storage";

interface SettingsFormProps {
  defaultValues: Settings;
  onSubmit: (values: Settings) => Promise<void>;
}

export function SettingsForm({ defaultValues, onSubmit }: SettingsFormProps) {
  const form = useForm({ resolver: zodResolver(settingsSchema), defaultValues });

  const submit = form.handleSubmit(async (values) => {
    await onSubmit(values);
    form.reset(values);
    toast.success(t("saved"));
  });

  return (
    <Form {...form}>
      <form onSubmit={submit} className="grid gap-6">
        <FormField
          control={form.control}
          name="enabled"
          render={({ field }) => (
            <FormItem className="flex items-center justify-between">
              <FormLabel>{t("enabledLabel")}</FormLabel>
              <FormControl>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </FormControl>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="greeting"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("greetingLabel")}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormDescription>{t("greetingHelp")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="theme"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("themeLabel")}</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="system">{t("themeSystem")}</SelectItem>
                  <SelectItem value="light">{t("themeLight")}</SelectItem>
                  <SelectItem value="dark">{t("themeDark")}</SelectItem>
                </SelectContent>
              </Select>
            </FormItem>
          )}
        />
        <Button type="submit" className="justify-self-end" disabled={!form.formState.isDirty}>
          {t("save")}
        </Button>
      </form>
    </Form>
  );
}
