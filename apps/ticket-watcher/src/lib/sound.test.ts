import { expect, test } from "bun:test";
import { alertMelody } from "./sound";

test("the ticket alert is longer and higher than the blocked one", () => {
  const available = alertMelody("available");
  const blocked = alertMelody("blocked");
  expect(available.length).toBeGreaterThan(blocked.length);
  const top = (notes: typeof available) => Math.max(...notes.map((note) => note.frequency));
  expect(top(available)).toBeGreaterThan(top(blocked));
});
