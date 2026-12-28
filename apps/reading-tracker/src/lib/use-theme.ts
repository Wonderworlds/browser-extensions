import { useStorageItem } from "@repo/extension-kit/react";
import { applyTheme } from "@repo/ui/lib/theme";
import { useEffect } from "react";
import { settings } from "./storage";

/** Applies the user's theme preference to the current extension page. */
export function useTheme(): void {
  const [{ theme }] = useStorageItem(settings);
  useEffect(() => applyTheme(theme), [theme]);
}
