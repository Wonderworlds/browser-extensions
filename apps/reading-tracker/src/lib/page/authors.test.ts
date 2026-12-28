import { expect, test } from "bun:test";
import { analysePage } from "./analyse";
import { cleanAuthors, pageAuthors } from "./authors";
import { pageTags } from "./tags";

const parse = (body: string) =>
  new DOMParser().parseFromString(`<html><head></head><body>${body}</body></html>`, "text/html");
const authors = (body: string) => pageAuthors(parse(body));

test("reads links, definition lists and plain texts", () => {
  expect(
    authors(`<div><span>Author(s):</span> <a href="/author/1">Mara Voss</a></div>
      <div><span>Artist:</span> <a href="/artist/2">Tomo Ishida</a>, <a href="#">Mara Voss</a></div>`),
  ).toEqual(["Mara Voss", "Tomo Ishida"]);
  expect(authors("<dl><dt>Auteur</dt><dd>Élise Marchand</dd></dl>")).toEqual(["Élise Marchand"]);
  expect(authors("<p>Author: Mara Voss, Tomo Ishida</p>")).toEqual(["Mara Voss", "Tomo Ishida"]);
  expect(authors("<p><b>Author &amp; Artist</b>: Mara Voss</p>")).toEqual(["Mara Voss"]);
});

test("several labels on one line do not mix", () => {
  const line = `<div><b>Author:</b> <a href="#">Mara Voss</a> <b>Genres:</b> <a href="#">Drama</a></div>`;
  expect(authors(line)).toEqual(["Mara Voss"]);
  expect(pageTags(parse(line))).toEqual(["Drama"]);
});

test("ignores sentences, comments and menus", () => {
  expect(authors("<p>Author’s note: thank you for reading</p>")).toEqual([]);
  expect(authors("<p>Artist in a small town, she paints</p>")).toEqual([]);
  expect(authors('<div class="comments"><p>Author: Bob</p></div>')).toEqual([]);
  expect(authors("<nav>Authors: <a href='/a'>Mara Voss</a></nav>")).toEqual([]);
});

test("cleans the names", () => {
  expect(
    cleanAuthors([
      " Mara  Voss (Story & Art)",
      "MARA VOSS",
      "Unknown",
      "Updating...",
      "https://a.test/author",
      "Ann & Bob",
      "12",
      "鳥山明",
    ]),
  ).toEqual(["Mara Voss", "Ann", "Bob", "鳥山明"]);
});

test("the data of the page is read too, also in a chapter", () => {
  const read = (data: object, type: string, path = "") =>
    analysePage(
      parse(`<h1>Iron Mist</h1><script type="${type}">${JSON.stringify(data)}</script>`),
      `https://a.test/manga/iron-mist${path}`,
    ).authors;
  const own = {
    title: "Iron Mist",
    slug: "iron-mist",
    status: "ongoing",
    authors: [{ id: 4, name: "Mara Voss" }],
    artist: "Tomo Ishida",
  };
  expect(read(own, "application/json", "/chapter-3")).toEqual(["Mara Voss", "Tomo Ishida"]);
  const book = {
    "@type": "Book",
    name: "Iron Mist",
    author: { "@type": "Person", name: "Mara Voss" },
  };
  expect(read(book, "application/ld+json")).toEqual(["Mara Voss"]);
});
