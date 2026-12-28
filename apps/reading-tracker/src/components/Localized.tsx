import { useStorageItem } from "@repo/extension-kit/react";
import { Fragment, type ReactNode, useLayoutEffect } from "react";
import { setLanguage } from "@/lib/i18n";
import { settings } from "@/lib/storage";

/** Displays a page once its language is known, and again when the user changes it. */
export function Localized({ children }: { children: ReactNode }) {
  const [{ language }, , loaded] = useStorageItem(settings);
  // During the render: the children call `t` right after.
  setLanguage(language);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return loaded ? <Fragment key={language}>{children}</Fragment> : null;
}
