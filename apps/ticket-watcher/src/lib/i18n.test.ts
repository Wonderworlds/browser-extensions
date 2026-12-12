import { expect, test } from "bun:test";
import { formatMessage, resolveLanguage } from "./i18n";

test("formatMessage fills named placeholders like chrome.i18n", () => {
  const entry = {
    message: "Alerte reçue sur $ARG1$ canal(aux) sur $ARG2$",
    placeholders: { arg1: { content: "$1" }, arg2: { content: "$2" } },
  };
  expect(formatMessage(entry, ["2", "3"])).toBe("Alerte reçue sur 2 canal(aux) sur 3");
});

test("formatMessage: positional, missing and escaped substitutions", () => {
  expect(formatMessage({ message: "$1 — $2" }, ["Concert"])).toBe("Concert — ");
  expect(formatMessage({ message: "Prix : 5 $$" })).toBe("Prix : 5 $");
  expect(formatMessage({ message: "Sans argument" }, ["x"])).toBe("Sans argument");
});

test.each([
  ["system", "fr-FR", "fr"],
  ["system", "en-US", "en"],
  ["system", "de", "en"],
  ["fr", "en-US", "fr"],
  ["en", "fr", "en"],
] as const)("resolveLanguage(%p, %p) -> %p", (preference, ui, expected) => {
  expect(resolveLanguage(preference, ui)).toBe(expected);
});
