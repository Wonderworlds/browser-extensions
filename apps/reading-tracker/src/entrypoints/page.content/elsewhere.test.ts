import { afterEach, expect, spyOn, test } from "bun:test";
import { readElsewhere } from "./elsewhere";

const fetching = spyOn(globalThis, "fetch");
afterEach(() => fetching.mockReset());
const ORIGIN = "https://a.test";

const page = `<html><head><title>Iron Mist</title></head><body><h1>Iron Mist</h1><ul>${[1, 2, 3]
  .map((n) => `<li><a href="/manga/iron-mist/chapter-${n}">Chapter ${n}</a></li>`)
  .join("")}</ul></body></html>`;

test("reads the number of chapters on the page of the work", async () => {
  const headers = { "content-type": "text/html; charset=utf-8" };
  fetching.mockResolvedValue(new Response(page, { headers }));
  const analysis = await readElsewhere(`${ORIGIN}/manga/iron-mist`, {}, ORIGIN);
  expect(analysis).toMatchObject({ kind: "work", title: "Iron Mist", total: 3 });
  expect(analysis?.chapters).toHaveLength(3);
});

test("never contacts another site", async () => {
  expect(await readElsewhere("https://b.test/manga/iron-mist", {}, ORIGIN)).toBeNull();
  expect(fetching).not.toHaveBeenCalled();
});

test("ignores errors of the site and files", async () => {
  fetching.mockResolvedValueOnce(new Response("no", { status: 403 }));
  expect(await readElsewhere(`${ORIGIN}/w`, {}, ORIGIN)).toBeNull();
  fetching.mockResolvedValueOnce(new Response("{}", { headers: { "content-type": "text/json" } }));
  expect(await readElsewhere(`${ORIGIN}/w`, {}, ORIGIN)).toBeNull();
});
