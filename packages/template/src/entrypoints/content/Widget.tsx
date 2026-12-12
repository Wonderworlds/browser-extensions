import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { Card, CardContent } from "@repo/ui/components/card";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import { clickCount, settings } from "@/lib/storage";

/** Floating widget rendered in the page, inside a shadow root. */
export function Widget() {
  const [{ greeting }] = useStorageItem(settings);
  const [count] = useStorageItem(clickCount);

  return (
    <Card className="fixed right-4 bottom-4 w-64 py-4 shadow-lg">
      <CardContent className="grid gap-3 px-4">
        <p className="text-sm">{greeting}</p>
        <Button size="sm" onClick={() => messaging.sendMessage("incrementClicks", { by: 1 })}>
          {t("widgetButton")} · {count}
        </Button>
      </CardContent>
    </Card>
  );
}
