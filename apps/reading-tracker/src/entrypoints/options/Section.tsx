import { Badge } from "@repo/ui/components/badge";
import { type ReactNode, useId } from "react";

export function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id={id} className="font-semibold text-base">
          {title}
        </h2>
        {count !== undefined && <Badge variant="secondary">{count}</Badge>}
      </div>
      {children}
    </section>
  );
}

/** Bordered box whose children are separated by lines. */
export function Box({ children }: { children: ReactNode }) {
  return <div className="divide-y overflow-hidden rounded-lg border">{children}</div>;
}

export function Line({
  title,
  text,
  labelFor,
  children,
}: {
  title: string;
  text?: string | undefined;
  /** Id of the control: the title is then its label. */
  labelFor?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        {labelFor ? (
          <label htmlFor={labelFor} className="block font-medium text-sm">
            {title}
          </label>
        ) : (
          <p className="break-words font-medium text-sm">{title}</p>
        )}
        {text && <p className="text-muted-foreground text-xs leading-relaxed">{text}</p>}
      </div>
      {children}
    </div>
  );
}
