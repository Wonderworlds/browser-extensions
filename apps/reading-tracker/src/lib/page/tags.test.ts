import { expect, test } from "bun:test";
import { analysePage } from "./analyse";
import { cleanTags, pageTags } from "./tags";

const parse = (body: string) =>
  new DOMParser().parseFromString(`<html><head></head><body>${body}</body></html>`, "text/html");
const tags = (body: string) => pageTags(parse(body));

test("reads the links after a label", () => {
  expect(
    tags(`<div class="row"><span>Genres:</span> <a href="/genre/action">Action</a>,
      <a href="/genre/slice-of-life">Slice of Life</a></div>
      <div class="row"><span>Author:</span> <a href="/author/x">Someone</a></div>`),
  ).toEqual(["Action", "Slice of Life"]);
});

test("reads a definition list, and several labels", () => {
  expect(
    tags(`<dl><dt>Genre(s)</dt><dd><a href="#">Drame</a> <a href="#">Horreur</a></dd>
      <dt>Status</dt><dd>Ongoing</dd><dt>Thèmes</dt><dd>Vampires, Magie</dd></dl>`),
  ).toEqual(["Drame", "Horreur", "Vampires", "Magie"]);
});

test("reads a plain text and small elements", () => {
  expect(tags("<p><b>Genres</b>: Action, Drama; Sci-Fi</p>")).toEqual([
    "Action",
    "Drama",
    "Sci-Fi",
  ]);
  expect(tags("<h3>Tags</h3><div><span>Magic</span><span>School Life (120)</span></div>")).toEqual([
    "Magic",
    "School Life",
  ]);
});

test("reads links to genres without a label", () => {
  expect(
    tags('<div><a href="/genres/action">Action</a><a href="/list?genre=drama">Drama</a></div>'),
  ).toEqual(["Action", "Drama"]);
});

test("ignores the menu of the site and other sentences", () => {
  const links = Array.from({ length: 50 }, (_, i) => `<a href="/genre/g${i}">Genre g${i}</a>`);
  expect(tags(`<nav>Genres: <a href="/genre/action">Action</a></nav>`)).toEqual([]);
  expect(tags(`<div>${links.join("")}</div>`)).toEqual([]);
  expect(tags("<p>Theme park story, with a twist</p>")).toEqual([]);
});

test("cleans the names", () => {
  expect(
    cleanTags(["#action", "Action ", "show more", "slice-of-life", "12", "x".repeat(60)]),
  ).toEqual(["Action", "Slice of life"]);
});

test("the data of the page is read too, also in a chapter", () => {
  const data = {
    title: "Iron Mist",
    slug: "iron-mist",
    status: "ongoing",
    genres: [{ name: "Steampunk" }],
  };
  const doc = parse(
    `<h1>Iron Mist</h1><script type="application/json">${JSON.stringify(data)}</script>`,
  );
  const read = (path: string) => analysePage(doc, `https://a.test/manga/iron-mist${path}`).tags;
  expect(read("")).toEqual(["Steampunk"]);
  expect(read("/chapter-3")).toEqual(["Steampunk"]);
});
