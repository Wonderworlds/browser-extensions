import { useStorageItem } from "@repo/extension-kit/react";
import { cn } from "@repo/ui/lib/utils";
import { SettingsIcon } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { useLibrary, useListId } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { libraryView } from "@/lib/storage";
import { useTheme } from "@/lib/use-theme";
import { LibraryPage } from "./LibraryPage";
import { ListChoice } from "./ListChoice";
import { ListContext } from "./list-context";
import { hrefOf, openTab, parseRoute } from "./route";
import { SettingsPage } from "./SettingsPage";
import { NavLink, TypeTabs } from "./TypeTabs";

const readHash = () => location.hash;

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function App() {
  useTheme();
  const hash = useSyncExternalStore(subscribe, readHash);
  const { section, tab: wanted } = parseRoute(hash);
  const listId = useListId();
  const [library, loaded] = useLibrary(listId);
  const [, , viewLoaded] = useStorageItem(libraryView); // Or the table would show before the cards.
  useEffect(() => {
    document.title = t("extName");
  }, []);

  const tab = openTab(library, wanted);
  const inSettings = section === "settings";
  const ready = loaded && viewLoaded && listId !== null;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b px-6 md:px-10">
        <nav aria-label={t("optNav")} className="flex h-13 items-center gap-3">
          {listId !== null && <ListChoice listId={listId} />}
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
            {ready && <TypeTabs library={library} current={inSettings ? null : tab} />}
          </div>
          <SettingsLink current={inSettings} />
        </nav>
      </header>
      {ready && (
        // Filters, selection and dialogs are about one list.
        <ListContext key={listId} value={listId}>
          {inSettings ? (
            <SettingsPage library={library} />
          ) : (
            <LibraryPage library={library} tab={tab} managingTags={section === "tags"} />
          )}
        </ListContext>
      )}
    </div>
  );
}

/** A gear, which widens to show its name under the mouse or with the keyboard. */
function SettingsLink({ current }: { current: boolean }) {
  return (
    <NavLink href={hrefOf("settings")} current={current} className="group gap-0 px-2.5">
      <SettingsIcon aria-hidden="true" className="size-4 shrink-0" />
      <span
        className={cn(
          "grid grid-cols-[0fr] transition-[grid-template-columns] duration-200 group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] motion-reduce:transition-none",
          current && "grid-cols-[1fr]",
        )}
      >
        <span className="overflow-hidden whitespace-nowrap">
          <span className="pl-2">{t("optSettings")}</span>
        </span>
      </span>
    </NavLink>
  );
}
