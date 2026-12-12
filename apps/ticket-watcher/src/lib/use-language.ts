import { createLogger } from "@repo/extension-kit/logger";
import { useStorageItem } from "@repo/extension-kit/react";
import { useEffect, useState } from "react";
import { currentLanguage, setLanguage } from "./i18n";
import type { Language } from "./model";
import { settings } from "./storage";

const log = createLogger("i18n");

/**
 * Applies the user's language to the current page. Returns the language shown: use it as a
 * `key` so the page re-renders its text once another catalog is loaded.
 */
export function useLanguage(): Language {
  const [{ language: preference }] = useStorageItem(settings);
  const [language, setShown] = useState(currentLanguage);
  useEffect(() => {
    let cancelled = false;
    setLanguage(preference)
      .then((next) => {
        if (!cancelled) {
          document.documentElement.lang = next;
          setShown(next);
        }
      })
      .catch((error: unknown) => log.warn("language not loaded", error));
    return () => {
      cancelled = true;
    };
  }, [preference]);
  return language;
}
