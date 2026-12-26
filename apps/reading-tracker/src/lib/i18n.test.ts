import { afterEach, expect, test } from "bun:test";
import en from "../../public/_locales/en/messages.json";
import fr from "../../public/_locales/fr/messages.json";
import { plural, setLanguage, t } from "./i18n";
import { settings, settingsSchema } from "./storage";

afterEach(() => setLanguage("fr"));

test("is in French until another language is chosen", () => {
  expect(settings.fallback.language).toBe("fr");
  expect(t("panelShowWork", ["Iron Mist"])).toBe("Voir la fiche de Iron Mist");
  setLanguage("en");
  expect(t("panelShowWork", ["Iron Mist"])).not.toContain("fiche");
  expect(t("panelShowWork", ["Iron Mist"])).toContain("Iron Mist");
});

test("plural rules follow the language", () => {
  expect(plural(0, "one", "other")).toBe("one");
  setLanguage("en");
  expect(plural(0, "one", "other")).toBe("other");
});

test("settings saved before the choice of language are kept", () => {
  const old = { theme: "dark", offer: "open", docked: true };
  expect(settingsSchema.parse(old)).toEqual({ ...settingsSchema.parse(old), theme: "dark" });
  expect(settingsSchema.parse(old).language).toBe("fr");
});

test("both languages have the same texts", () => {
  expect(Object.keys(en)).toEqual(Object.keys(fr));
});
