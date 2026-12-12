export type ThemePreference = "system" | "light" | "dark";

export const THEME_PREFERENCES = [
  "system",
  "light",
  "dark",
] as const satisfies readonly ThemePreference[];

/** Resolves a preference to the theme to display. */
export function resolveTheme(preference: ThemePreference, prefersDark: boolean): "light" | "dark" {
  if (preference === "system") {
    return prefersDark ? "dark" : "light";
  }
  return preference;
}

/**
 * Toggles the `dark` class on `root` according to `preference`, following the OS setting
 * live when it is "system". Returns a cleanup function.
 */
export function applyTheme(
  preference: ThemePreference,
  root: HTMLElement = document.documentElement,
): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const update = () => {
    root.classList.toggle("dark", resolveTheme(preference, media.matches) === "dark");
  };
  update();
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
