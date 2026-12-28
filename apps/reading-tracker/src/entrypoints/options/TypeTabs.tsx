import { Button } from "@repo/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import { cn } from "@repo/ui/lib/utils";
import { MenuIcon, PlusIcon } from "lucide-react";
import { type ComponentProps, useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import { type Library, MAX_TYPES } from "@/lib/model";
import { type TabCount, tabsOf } from "./library-view";
import { ALL_TYPES, hrefOf, UNTYPED } from "./route";
import { TypeNameDialog } from "./TypeNameDialog";

/** With more types, they are grouped in a menu. */
const MAX_TABS = 5;

const Count = ({ children }: { children: number }) => (
  <span className="text-muted-foreground text-xs tabular-nums">{children}</span>
);

/** One tab per type, each with its own table. */
export function TypeTabs({
  library,
  current,
}: {
  library: Library;
  /** null: another page is displayed. */
  current: string | null;
}) {
  const [adding, setAdding] = useState(false);
  const tabs = useMemo(() => tabsOf(library, Object.values(library.works)), [library]);
  const [all, ...types] = tabs;
  const full = library.types.length >= MAX_TYPES;
  return (
    <>
      {all && <TabLink tab={all} current={current} />}
      {library.types.length > MAX_TABS ? (
        <TypeMenu tabs={types} current={current} onAdd={full ? null : () => setAdding(true)} />
      ) : (
        <>
          {types.map((tab) => (
            <TabLink key={tab.id} tab={tab} current={current} />
          ))}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("typeAdd")}
            title={t("typeAdd")}
            onClick={() => setAdding(true)}
          >
            <PlusIcon />
          </Button>
        </>
      )}
      {adding && (
        <TypeNameDialog
          types={library.types}
          type={null}
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            location.hash = hrefOf("library", id);
          }}
        />
      )}
    </>
  );
}

function TabLink({ tab, current }: { tab: TabCount; current: string | null }) {
  return (
    <NavLink href={hrefOf("library", tab.id)} current={tab.id === current}>
      <span className="max-w-40 truncate">{tab.name}</span> <Count>{tab.count}</Count>
    </NavLink>
  );
}

function TypeMenu({
  tabs,
  current,
  onAdd,
}: {
  tabs: readonly TabCount[];
  current: string | null;
  onAdd: (() => void) | null;
}) {
  const shown = tabs.find((tab) => tab.id === current);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={cn("h-9", shown && "bg-muted")}
          aria-label={shown ? t("typeMenuOf", shown.name) : t("typeMenu")}
        >
          <MenuIcon aria-hidden="true" />
          <span className="max-w-40 truncate">{shown?.name ?? t("types")}</span>
          {shown && <Count>{shown.count}</Count>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {tabs.map((tab) => (
          <DropdownMenuItem key={tab.id} asChild className={cn(tab === shown && "bg-muted")}>
            <a
              href={hrefOf("library", tab.id)}
              aria-current={tab === shown ? "page" : undefined}
              className={cn(tab.id === UNTYPED && "text-muted-foreground")}
            >
              <span className="min-w-0 flex-1 truncate">{tab.name}</span> <Count>{tab.count}</Count>
            </a>
          </DropdownMenuItem>
        ))}
        {onAdd && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t("typeAdd")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function NavLink({
  current,
  className,
  ...props
}: ComponentProps<"a"> & { current: boolean }) {
  return (
    <a
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 font-medium text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
        current && "bg-muted",
        className,
      )}
      {...props}
    />
  );
}

/** Where a work without result may be: the other tabs that have some. */
export function OtherTabs({ tabs }: { tabs: readonly TabCount[] }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {tabs
        .filter((tab) => tab.id !== ALL_TYPES && tab.count > 0)
        .map((tab) => (
          <Button key={tab.id} asChild variant="outline" size="sm">
            <a href={hrefOf("library", tab.id)}>
              {t("typeFoundIn", [String(tab.count), tab.name])}
            </a>
          </Button>
        ))}
    </div>
  );
}
