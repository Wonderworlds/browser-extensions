import { describe, expect, test } from "bun:test";
import { scannedListSchema } from "../model";
import { scanLists, stateOfName } from "./scan";

const scan = (html: string, path = "/user/list") => {
  const lists = scanLists(
    new DOMParser().parseFromString(html, "text/html"),
    `https://lantern.test${path}`,
  );
  for (const list of lists) {
    expect(scannedListSchema.safeParse(list).success).toBe(true);
  }
  return lists;
};

const card = (slug: string, title: string, info = "") => `<li><a href="/manga/${slug}">
  <img src="/c/${slug}.jpg" alt="${title}"></a>
  <div><a href="/manga/${slug}">${title}</a><span>${info}</span></div></li>`;

test("stateOfName", () => {
  expect(stateOfName("Reading (12)")).toBe("reading");
  expect(stateOfName("Terminées")).toBe("done");
  expect(stateOfName("Plan to Read")).toBe("todo");
  expect(stateOfName("À lire")).toBe("todo");
  expect(stateOfName("Dropped")).toBe("paused");
  expect(stateOfName("En pause")).toBe("paused");
  expect(stateOfName("Read later")).toBe("todo");
  expect(stateOfName("My shelf")).toBeNull();
});

test("one list per heading, with covers and progress", () => {
  const lists = scan(`
    <nav><a href="/manga/random-one">Random</a><a href="/manga/random-two">Random 2</a></nav>
    <h2>Reading (2)</h2><ul>${card("iron-mist", "Iron Mist", "Ch. 12 / 140")}
      ${card("red-sand", "Red Sand", "Read 3 of 77")}</ul>
    <h2>Completed</h2><ul>${card("old-lantern", "Old Lantern", "40/40")}</ul>
    <section><h2>On hold</h2><ul>${card("grey-tide", "Grey Tide")}</ul></section>
    <h2>Recommended for you</h2><ul>${card("sea-a", "Sea A")}${card("sea-b", "Sea B")}</ul>
    <aside><ul>${card("top-a", "Top A")}${card("top-b", "Top B")}</ul></aside>`);
  expect(lists.map(({ name, state }) => [name, state])).toEqual([
    ["Reading", "reading"],
    ["Completed", "done"],
    ["On hold", "paused"],
  ]);
  expect(lists[0]?.works).toEqual([
    {
      title: "Iron Mist",
      key: "/iron-mist",
      url: "https://lantern.test/manga/iron-mist",
      cover: "https://lantern.test/c/iron-mist.jpg",
      read: 12,
      total: 140,
      authors: [],
      state: null,
    },
    {
      title: "Red Sand",
      key: "/red-sand",
      url: "https://lantern.test/manga/red-sand",
      cover: "https://lantern.test/c/red-sand.jpg",
      read: 3,
      total: 77,
      authors: [],
      state: null,
    },
  ]);
  expect(lists[1]?.works[0]).toMatchObject({ title: "Old Lantern", read: 40, total: 40 });
});

test("the active tab names the list; links to chapters give the progress", () => {
  const row = (slug: string, title: string, chapter: number) => `<div class="row">
    <a href="/title/${slug}">${title}</a>
    <a href="/title/${slug}/991-chapter-${chapter}">Continue</a>
    <a href="/title/${slug}/992-chapter-90">Chapter 90</a></div>`;
  const lists = scan(`<div class="tabs"><button>Reading</button>
    <button class="active">On hold</button></div>
    <main><div class="grid">${row("ab1-iron-mist", "Iron Mist", 12)}
    ${row("cd2-red-sand", "Red Sand", 4)}</div></main>`);
  expect(lists).toHaveLength(1);
  expect(lists[0]).toMatchObject({ name: "On hold", state: "paused" });
  expect(lists[0]?.works.map(({ title, read, total }) => [title, read, total])).toEqual([
    ["Iron Mist", 12, 90],
    ["Red Sand", 4, 90],
  ]);
});

test("the active tab wins over the title of the page, even for one work", () => {
  const lists = scan(`<h1>Followed titles</h1><div role="tablist">
    <button role="tab" aria-selected="false">Reading</button>
    <button role="tab" aria-selected="true">Completed</button></div>
    <div class="cards"><div><a href="/manga/iron-mist">Iron Mist</a><span>Ch. 12 / 12</span></div></div>`);
  expect(lists).toMatchObject([
    { name: "Completed", state: "done", works: [{ title: "Iron Mist", read: 12 }] },
  ]);
});

test("table rows", () => {
  const row = (slug: string, title: string, read: string) =>
    `<tr><td>1</td><td><a href="/series/${slug}">${title}</a></td><td>${read}</td></tr>`;
  const [list] = scan(`<h1>My shelf</h1><table><tbody>${row("iron-mist", "Iron Mist", "12 / ?")}
    ${row("red-sand", "Red Sand", "Chapter 77")}</tbody></table>`);
  expect(list).toMatchObject({ name: "My shelf", state: "reading" });
  expect(list?.works.map(({ read, total }) => [read, total])).toEqual([
    [12, null],
    [null, 77],
  ]);
});

test("the chapters of a work are not a list", () => {
  expect(
    scan(
      `<h1>Iron Mist</h1><ul><li><a href="/manga/iron-mist/chapter-1">Chapter 1</a></li>
      <li><a href="/manga/iron-mist/chapter-2">Chapter 2</a></li></ul>`,
      "/manga/iron-mist",
    ),
  ).toEqual([]);
  expect(scan("<p>Nothing</p>")).toEqual([]);
});

describe("the name of the column before each title", () => {
  const titlesOf = (rows: string) =>
    scan(`<h2>Reading</h2><table><tbody>${rows}</tbody></table>`)[0]?.works.map((w) => w.title);
  const works = [
    ["iron-mist", "Iron Mist"],
    ["red-sand", "Red Sand"],
    ["old-lantern", "Old Lantern"],
  ] as const;
  const row = (cell: (slug: string, title: string) => string) =>
    works.map(([slug, title]) => `<tr><td class="field title">${cell(slug, title)}</td></tr>`);
  const titles = works.map(([, title]) => title);

  test("in a label, beside the link", () => {
    const cell = (slug: string, title: string) =>
      `<label>title</label><div class="value"><a href="/manga/${slug}">${title}</a></div>`;
    expect(titlesOf(row(cell).join(""))).toEqual(titles);
  });

  test("in any other element, or inside the link", () => {
    const beside = (slug: string, title: string) =>
      `<span class="hidden">Titre :</span> <a href="/manga/${slug}">${title}</a>`;
    expect(titlesOf(row(beside).join(""))).toEqual(titles);
    const inside = (slug: string, title: string) =>
      `<a href="/manga/${slug}"><span>Volume</span> ${title}</a>`;
    expect(titlesOf(row(inside).join(""))).toEqual(titles);
  });

  test("a real title keeps its first word", () => {
    const cell = (slug: string, title: string) => `<a href="/manga/${slug}">${title}</a>`;
    const real = [
      cell("book-lovers", "Book Lovers"),
      cell("book-of-tides", "Book of Tides"),
      cell("book-club", "Book Club"),
    ];
    expect(titlesOf(real.map((link) => `<tr><td>${link}</td></tr>`).join(""))).toEqual([
      "Book Lovers",
      "Book of Tides",
      "Book Club",
    ]);
    expect(titlesOf(`${row(cell).join("")}<tr><td>${real[0]}</td></tr>`)).toContain("Book Lovers");
  });
});
