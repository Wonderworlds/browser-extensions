import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { BellRingIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { channelLabel } from "@/lib/labels";
import { NOTIFIERS } from "@/lib/notifiers";
import { messaging } from "@/lib/protocol";
import { channels } from "@/lib/storage";

/** Which channels will ring, and a button to check they really do. */
export function ChannelsFooter({ className }: { className?: string }) {
  const [config] = useStorageItem(channels);
  const [sending, setSending] = useState(false);

  const test = async () => {
    setSending(true);
    try {
      const deliveries = await messaging.sendMessage("testAlert", undefined);
      if (deliveries.length === 0) {
        toast.error(t("noChannel"));
        return;
      }
      const ok = deliveries.filter((delivery) => delivery.ok).length;
      const message = t("testResult", [String(ok), String(deliveries.length)]);
      if (ok === deliveries.length) {
        toast.success(message);
      } else {
        toast.error(message);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <footer
      className={cn("flex flex-wrap items-center gap-3 text-muted-foreground text-xs", className)}
    >
      {NOTIFIERS.map((notifier) => {
        const ready = notifier.isReady(config);
        return (
          <span key={notifier.id} className="flex items-center gap-1.5">
            <span
              className={cn("size-2 rounded-full", ready ? "bg-success" : "bg-muted-foreground/40")}
              aria-hidden="true"
            />
            <span className={ready ? "text-foreground" : "line-through"}>
              {channelLabel(notifier.id)}
            </span>
          </span>
        );
      })}
      <Button size="xs" variant="ghost" className="ml-auto" disabled={sending} onClick={test}>
        <BellRingIcon />
        {t("testAlert")}
      </Button>
    </footer>
  );
}
