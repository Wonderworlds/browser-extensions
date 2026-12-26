import "./test-i18n";
import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeWork } from "@/lib/test-utils";
import { WorkPicker } from "./WorkPicker";

afterEach(cleanup);

const iron = makeWork({ id: "iron", title: "Brume de fer", altTitles: ["Iron Mist"], total: 12 });
const etale = makeWork({
  id: "etale",
  title: "Étale",
  saga: { id: "tides", volume: 3 },
  lastReadAt: 5,
});
const kitsune = makeWork({ id: "kitsune", title: "Kitsune 404", lastReadAt: 9 });
const library: Library = {
  ...EMPTY_LIBRARY,
  works: { iron, etale, kitsune },
  sagas: [{ id: "tides", title: "Cycle des Marées" }],
};

const options = () => screen.queryAllByRole("option").map((option) => option.textContent);
const field = () => screen.getByRole("combobox");
const type = (value: string) => fireEvent.change(field(), { target: { value } });

function show(value: Work | null = null) {
  const onPick = mock((_work: Work) => {});
  render(<WorkPicker library={library} suggestions={[iron]} onPick={onPick} value={value} />);
  return onPick;
}

test("shows the suggestions first, then the recent works", () => {
  show();
  expect(options()).toEqual([
    expect.stringContaining("Brume de fer"),
    expect.stringContaining("Kitsune 404"),
    expect.stringContaining("Étale"),
  ]);
  expect(screen.getByRole("group", { name: "Suggestions" })).toBeTruthy();
});

test("filters on titles, alternative titles and sagas, without accents or case", () => {
  show();
  type("IRON mist");
  expect(options()).toEqual([expect.stringContaining("Brume de fer")]);
  type("etale");
  expect(options()).toEqual([expect.stringContaining("Étale")]);
  type("marees");
  expect(options()).toEqual([expect.stringContaining("Étale")]);
  type("rien");
  expect(options()).toEqual([]);
  expect(screen.getByRole("status").textContent).toBe("Aucune œuvre ne correspond.");
});

test("picks with the keyboard", () => {
  const onPick = show();
  fireEvent.keyDown(field(), { key: "ArrowDown" });
  const active = field().getAttribute("aria-activedescendant") ?? "";
  expect(document.getElementById(active)?.textContent).toContain("Kitsune 404");
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(onPick.mock.calls.at(0)?.[0]).toBe(kitsune);
});

test("Escape closes the list, an arrow opens it again", () => {
  const onPick = show();
  fireEvent.keyDown(field(), { key: "Escape" });
  expect(field().getAttribute("aria-expanded")).toBe("false");
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(onPick).not.toHaveBeenCalled();
  fireEvent.keyDown(field(), { key: "ArrowDown" });
  expect(options()).toHaveLength(3);
});

test("shows the chosen work and picks with a click", () => {
  const onPick = show(kitsune);
  expect(field()).toHaveProperty("value", "Kitsune 404");
  type("brume");
  fireEvent.click(screen.getByRole("option"));
  expect(onPick.mock.calls.at(0)?.[0]).toBe(iron);
});
