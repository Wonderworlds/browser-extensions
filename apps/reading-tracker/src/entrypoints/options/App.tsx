import { cn } from "@repo/ui/lib/utils";
import { useEffect, useSyncExternalStore } from "react";
import { ListMenu } from "@/components/ListMenu";
import { useLibrary, useListId } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import { useTheme } from "@/lib/use-theme";
import { attempt } from "./actions";
import { LibraryPage } from "./LibraryPage";
import { ListContext } from "./list-context";
import { SettingsPage } from "./SettingsPage";

const SECTIONS = ["library", "settings", "tags"] as const;
type Section = (typeof SECTIONS)[number];

const readHash = (): Section =>
  SECTIONS.find((section) => location.hash === `#${section}`) ?? "library";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The section is in the address: links of the panel, "back" and reload all lead to it. */
export function App() {
  useTheme();
  const section = useSyncExternalStore(subscribe, readHash);
  const listId = useListId();
  const [library, loaded] = useLibrary(listId);
  useEffect(() => {
    document.title = t("extName");
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b px-6 md:px-12">
        <nav aria-label={t("optNav")} className="flex h-13 items-center gap-1">
          <NavLink href="#library" current={section !== "settings"}>
            {t("optLibrary")}
          </NavLink>
          <NavLink href="#settings" current={section === "settings"}>
            {t("optSettings")}
          </NavLink>
          {listId !== null && (
            <div className="ml-auto min-w-0">
              <ListMenu
                listId={listId}
                onChoose={(chosen) =>
                  void attempt(() => messaging.sendMessage("list.choose", { listId: chosen }))
                }
                onManage={() => {
                  location.hash = "settings";
                }}
              />
            </div>
          )}
        </nav>
      </header>
      {loaded && listId !== null && (
        // Filters, selection and dialogs are about one list.
        <ListContext key={listId} value={listId}>
          {section === "settings" ? (
            <SettingsPage library={library} />
          ) : (
            <LibraryPage library={library} managingTags={section === "tags"} />
          )}
        </ListContext>
      )}
    </div>
  );
}

function NavLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: string;
}) {
  return (
    <a
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex h-9 items-center rounded-md px-3.5 font-medium text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
        current && "bg-muted",
      )}
    >
      {children}
    </a>
  );
}
