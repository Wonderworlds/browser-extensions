import { describe, expect, test } from "bun:test";
import { cardAuthors, cardStates } from "./cards";
import { scanLists } from "./scan";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const cardIn = (html: string) => {
  const card = parse(`<div id="card"><a href="/manga/iron-mist">Iron Mist</a>${html}</div>`);
  return card.querySelector("#card") ?? card.body;
};
const authors = (html: string) => cardAuthors(cardIn(html), "Iron Mist");
const states = (...cards: string[]) =>
  cardStates(cards.map((html) => ({ element: cardIn(html), title: "Iron Mist" })));

describe("authors of a card", () => {
  test('in links, classes, labels, or after "by"', () => {
    expect(
      authors('<a href="/author/show/12">Mara Voss</a> <a href="/author/9">Rui Senda</a>'),
    ).toEqual(["Mara Voss", "Rui Senda"]);
    expect(authors('<div class="book-author"><b>Author:</b> <i>Mara Voss</i></div>')).toEqual([
      "Mara Voss",
    ]);
    expect(authors("<p>Auteur : Élise Marchand</p>")).toEqual(["Élise Marchand"]);
    expect(authors("<small>by Mara Voss, Tomo Ishida</small>")).toEqual([
      "Mara Voss",
      "Tomo Ishida",
    ]);
  });

  test("last name first is put back in order", () => {
    expect(authors('<a href="/author/1">Le Guin, Ursula K.</a>')).toEqual(["Ursula K. Le Guin"]);
    expect(authors('<span class="author">Voss, Mara</span>')).toEqual(["Mara Voss"]);
    expect(authors('<span class="author">CLAMP, Mara Voss</span>')).toEqual(["CLAMP", "Mara Voss"]);
  });

  test("nobody when the card does not say", () => {
    expect(authors("<span>Ch. 12</span><span>Updated by admin</span>")).toEqual([]);
    expect(authors('<div class="review"><a href="/author/3">Bob</a></div>')).toEqual([]);
    expect(authors('<span class="author">Unknown</span><i class="authorized">Bob</i>')).toEqual([]);
  });
});

describe("status of a card", () => {
  const badge = (text: string, name = "badge") => `<span class="${name}">${text}</span>`;

  test("words of the reader; the shared ones once the place is known", () => {
    expect(states(badge("Plan to read"), badge("Completed"), badge("on-hold"), "")).toEqual([
      "todo",
      "done",
      "paused",
      null,
    ]);
    expect(states(badge("Completed", "my-status"))).toEqual(["done"]);
  });

  test("the publication is not the reading", () => {
    expect(states(badge("Completed"), badge("Ongoing"), badge("Dropped"))).toEqual([
      null,
      null,
      null,
    ]);
    expect(states(badge("Completed"), badge("Completed"))).toEqual([null, null]);
    expect(states("<button>Read</button>", "<button>Read</button>")).toEqual([null, null]);
  });

  test("the choice of a menu, not its other choices", () => {
    const options = (chosen: string) =>
      `<select>${["Add to a list", "Completed", "Reading"].map((o) => `<option${o === chosen ? " selected" : ""}>${o}</option>`).join("")}</select>`;
    expect(states(options("Completed"), options("Add to a list"))).toEqual(["done", null]);
    const buttons = (on: string) =>
      ["Reading", "Completed"]
        .map((b) => `<button aria-pressed="${b === on}">${b}</button>`)
        .join("");
    expect(states(buttons("Completed"), buttons(""))).toEqual(["done", null]);
  });
});

test("a table of books, with its shelves", () => {
  const row = (slug: string, title: string, author: string, shelf: string) => `<tr>
    <td class="field title"><label>title</label><a href="/book/show/${slug}">${title}</a></td>
    <td class="field author"><label>author</label><div><a href="/author/show/7">${author}</a> <span>*</span></div></td>
    <td class="field shelves"><label>shelves</label><span><a href="/review/list?shelf=${shelf}">${shelf}</a></span></td></tr>`;
  const [list] = scanLists(
    parse(`<h1>My books</h1><table><thead><tr><th>title</th><th>author</th><th>shelves</th></tr></thead>
      <tbody>${row("1-iron-mist", "Iron Mist", "Voss, Mara", "read")}
      ${row("2-red-sand", "Red Sand", "Ishida, Tomo", "currently-reading")}
      ${row("3-old-lantern", "Old Lantern", "Marchand, Élise", "to-read")}</tbody></table>`),
    "https://books.test/review/list",
  );
  expect(list?.works.map(({ title, authors: names, state }) => [title, names, state])).toEqual([
    ["Iron Mist", ["Mara Voss"], "done"],
    ["Red Sand", ["Tomo Ishida"], "reading"],
    ["Old Lantern", ["Élise Marchand"], "todo"],
  ]);
});

test("columns named only by their header", () => {
  const row = (slug: string, title: string, cells: string[]) =>
    `<tr><td><a href="/series/${slug}">${title}</a></td>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  const [list] = scanLists(
    parse(`<h1>Ma liste</h1><table><thead><tr><th>Titre</th><th>Auteur</th><th>Mon statut</th></tr></thead>
      <tbody>${row("iron-mist", "Iron Mist", ["Mara Voss", "Terminé"])}
      ${row("red-sand", "Red Sand", ["Tomo Ishida", "En cours"])}</tbody></table>`),
    "https://books.test/liste",
  );
  expect(list?.works.map(({ authors: names, state }) => [names, state])).toEqual([
    [["Mara Voss"], "done"],
    [["Tomo Ishida"], "reading"],
  ]);
});
