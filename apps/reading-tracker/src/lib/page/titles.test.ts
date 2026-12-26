import { describe, expect, test } from "bun:test";
import { cleanTitle, pickTitle } from "./titles";

const site = { name: "Lantern Scans", host: "www.lanternscans.test" };
const clean = (raw: string) => cleanTitle(raw, site);

describe("cleanTitle", () => {
  const cases: [string, string | null][] = [
    ["Iron Mist - Chapter 12 - Lantern Scans", "Iron Mist"],
    ["Iron Mist Chapter 12: The Duel | Lantern Scans", "Iron Mist"],
    ["Iron Mist – Chapitre 12.5 – LanternScans", "Iron Mist"],
    ["Iron Mist, Vol. 2 Ch. 15", "Iron Mist"],
    ["Chapter 12 - Iron Mist - Lantern Scans", "Iron Mist"],
    ["Read Iron Mist Manga Online Free", "Iron Mist"],
    ["Read My Mind", "Read My Mind"],
    ["Iron Mist - The Second Night | lanternscans.test", "Iron Mist - The Second Night"],
    ["Re:Iron - Starting Over", "Re:Iron - Starting Over"],
    ["Spider-Lantern", "Spider-Lantern"],
    ["86", "86"],
    ["Brume de fer Scan VF", "Brume de fer"],
    ["Iron Mist: Chapter 3", "Iron Mist"],
    ["Chapter 12", null],
    ["Lantern Scans", null],
    ["Read Manga Online", null],
    ["", null],
  ];
  for (const [raw, expected] of cases) {
    test(raw || "(empty)", () => expect(clean(raw)).toBe(expected));
  }
});

test("pickTitle prefers the surest, unless the address says otherwise", () => {
  expect(pickTitle(["Iron Mist", "Other"], "/x7k-iron-mist")).toBe("Iron Mist");
  expect(pickTitle(["Old Lantern", "Iron Mist"], "/iron-mist")).toBe("Iron Mist");
  expect(pickTitle([null, "鉄の霧"], "/iron-mist")).toBe("鉄の霧");
  expect(pickTitle([null], "/iron-mist")).toBeNull();
});
