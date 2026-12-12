import { expect, test } from "bun:test";
import {
  analyzeJson,
  applyRolling,
  parseCurl,
  pickRequestCandidates,
  suggestRolling,
} from "./requests";

const URL_42 =
  "https://projects.example.test/projects/libasm/slots.json?team_id=1&start=2026-12-07&end=2026-12-14";

test("date parameters become rolling ones that keep their span", () => {
  expect(suggestRolling(URL_42)).toEqual([
    { param: "start", offsetDays: 0 },
    { param: "end", offsetDays: 7 },
  ]);
  expect(suggestRolling("https://a.test/x?page=2")).toEqual([]);
});

test("rolling dates are recomputed from today", () => {
  const now = new Date(2026, 11, 30, 18, 0).getTime();
  const url = applyRolling(URL_42, suggestRolling(URL_42), now);
  expect(new URL(url).searchParams.get("start")).toBe("2026-12-30");
  expect(new URL(url).searchParams.get("end")).toBe("2027-01-06");
  expect(new URL(url).searchParams.get("team_id")).toBe("1");
  expect(applyRolling(URL_42, [], now)).toBe(URL_42);
});

test("parseCurl keeps only the URL", () => {
  const command = `curl --url '${URL_42}' \\
  -H 'accept: application/json' \\
  -b 'session=SECRET; other=1' \\
  -H 'x-csrf-token: TOKEN'`;
  const parsed = parseCurl(command);
  expect(parsed).toEqual({ ok: true, url: URL_42 });
  expect(JSON.stringify(parsed)).not.toContain("SECRET");
  expect(parseCurl(`curl "${URL_42}" -H "accept: */*"`)).toEqual({ ok: true, url: URL_42 });
});

test("parseCurl refuses requests that are not GET", () => {
  expect(parseCurl(`curl '${URL_42}' -X POST`)).toEqual({ ok: false, error: "notGet" });
  expect(parseCurl(`curl '${URL_42}' --data-raw 'a=1'`)).toEqual({ ok: false, error: "notGet" });
  expect(parseCurl(`curl '${URL_42}' -X GET`)).toMatchObject({ ok: true });
  expect(parseCurl("curl -H 'a: b'")).toEqual({ ok: false, error: "noUrl" });
});

test("request candidates: same-site data requests, newest first, no duplicates", () => {
  const origin = "https://projects.example.test";
  const entries = [
    { name: `${origin}/a.json`, initiatorType: "fetch", startTime: 1 },
    { name: `${origin}/app.js`, initiatorType: "fetch", startTime: 2 },
    { name: `${origin}/slots.json?x=1`, initiatorType: "xmlhttprequest", startTime: 5 },
    { name: "https://tracker.test/t", initiatorType: "fetch", startTime: 6 },
    { name: `${origin}/logo.png`, initiatorType: "img", startTime: 7 },
    { name: `${origin}/a.json`, initiatorType: "fetch", startTime: 8 },
  ];
  expect(pickRequestCandidates(entries, origin)).toEqual([
    `${origin}/a.json`,
    `${origin}/slots.json?x=1`,
  ]);
});

test("analyzeJson finds lists and guesses their fields", () => {
  const slots = [
    {
      ids: "a,b",
      start: "2026-12-13T11:00:00.000+01:00",
      end: "2026-12-13T12:00:00.000+01:00",
      id: "s1",
      title: "Available",
    },
  ];
  expect(analyzeJson(slots)).toEqual([
    {
      path: "",
      count: 1,
      fields: ["ids", "start", "end", "id", "title"],
      idPath: "id",
      startPath: "start",
      endPath: "end",
      labelPath: "title",
    },
  ]);
  const nested = analyzeJson({
    data: { events: [{ date: 1_797_000_000, name: "X" }] },
    meta: { total: 1 },
  });
  expect(nested).toMatchObject([{ path: "data.events", startPath: "date", labelPath: "name" }]);
  expect(analyzeJson([])).toMatchObject([{ path: "", count: 0, fields: [] }]);
});
