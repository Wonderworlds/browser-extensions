import { cn } from "@repo/ui/lib/utils";
import { Progress as ProgressPrimitive } from "radix-ui";
import type * as React from "react";

function Progress({
  className,
  value,
  reach = value,
  tone = "default",
  ...props
}: Omit<React.ComponentProps<typeof ProgressPrimitive.Root>, "value"> & {
  /** From 0 to 100. */
  value: number;
  /** Furthest value reached, drawn lighter behind when it is ahead of `value`. */
  reach?: number;
  tone?: "default" | "success";
}) {
  const percent = Math.min(100, Math.max(0, value));
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={percent}
      className={cn("relative h-1 w-full overflow-hidden rounded-full bg-muted", className)}
      {...props}
    >
      {reach > value && (
        <div
          data-slot="progress-reach"
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            tone === "success" ? "bg-success/35" : "bg-primary/35",
          )}
          style={{ width: `${Math.min(100, reach)}%` }}
        />
      )}
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "relative h-full rounded-full",
          tone === "success" ? "bg-success" : "bg-primary",
        )}
        style={{ width: `${percent}%` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
