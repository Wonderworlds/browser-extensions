import { describe, expect, test } from "bun:test";
import { analysisSchema } from "../model";
import { analysePage, isBetter, readPage } from "./analyse";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const analyse = (path: string, html: string, selectors = {}) => {
  const analysis = analysePage(parse(html), `https://lantern.test${path}`, selectors);
  expect(analysisSchema.safeParse(analysis).success).toBe(true);
  return analysis;
};

const strip = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `<div class="page"><img data-src="/p/${i + 1}.jpg" loading="lazy"></div>`,
  ).join("");
const paragraphs = Array.from(
  { length: 12 },
  () => `<p>${"The lanterns of the harbour went out one after the other. ".repeat(3)}</p>`,
).join("");

describe("chapter of images", () => {
  const html = `<html><head><title>Iron Mist - Chapter 12 - Lantern Scans</title>
    <meta property="og:site_name" content="Lantern Scans"></head><body>
    <nav><a href="/manga/other-work">Other Work</a></nav>
    <div class="breadcrumb"><a href="/">Home</a><a href="/manga/iron-mist/">Iron Mist</a></div>
    <select><option value="/manga/iron-mist/chapter-10">Chapter 10</option>
      <option value="/manga/iron-mist/chapter-11">Chapter 11</option>
      <option value="/manga/iron-mist/chapter-12" selected>Chapter 12</option>
      <option value="/manga/iron-mist/chapter-13">Chapter 13</option></select>
    <main>${strip(8)}</main>
    <section class="related"><a href="/manga/red-sand/chapter-99"><img width="300" height="450" src="/r.jpg"></a></section>
    </body></html>`;

  test("everything is found", () => {
    const page = analyse("/manga/iron-mist/chapter-12", html);
    expect(page).toMatchObject({
      kind: "chapter",
      key: "/iron-mist",
      title: "Iron Mist",
      chapter: 12,
      total: 13,
      pages: 8,
      hasZone: true,
      missing: false,
      workUrl: "https://lantern.test/manga/iron-mist/",
    });
    expect(page.chapters.map(({ n }) => n)).toEqual([10, 11, 12, 13]);
    expect(page.chapters[3]?.url).toBe("https://lantern.test/manga/iron-mist/chapter-13");
  });

  test("the zone is the element that holds the pages", () => {
    const { zone } = readPage(parse(html), "https://lantern.test/manga/iron-mist/chapter-12");
    expect(zone?.element.tagName).toBe("MAIN");
    expect(zone?.images).toHaveLength(8);
  });
});

test("previous and next buttons do not tell the total", () => {
  const page = analyse(
    "/iron-mist-chapter-12/",
    `<title>Iron Mist Chapter 12</title><a href="/iron-mist-chapter-11/">Prev</a>
     <a href="/iron-mist-chapter-13/">Next</a><div id="reader">${strip(3)}</div>`,
  );
  expect(page.total).toBeNull();
  expect(page.chapters.map(({ n }) => n)).toEqual([11, 12, 13]);
  expect(page.workUrl).toBeNull();
});

test("one page at a time: the number of pages comes from the reader", () => {
  const page = analyse(
    "/manga/iron-mist/chapter-12",
    `<title>Iron Mist Ch. 12</title><span>Page 3 / 20</span>
     <a href="/manga/iron-mist/chapter-12?page=4"><img id="page" width="800" height="1200" src="/3.jpg"></a>`,
  );
  expect(page).toMatchObject({ pages: 20, hasZone: true, title: "Iron Mist" });
});

test("chapter of a novel", () => {
  const page = analyse(
    "/novel/iron-mist/chapter-12-the-harbour",
    `<title>Iron Mist - Chapter 12: The harbour</title><h1>Chapter 12: The harbour</h1>
     <article>${paragraphs}</article><div class="comments">${paragraphs}${paragraphs}</div>`,
  );
  expect(page).toMatchObject({ key: "/novel/iron-mist", chapter: 12, pages: 0, hasZone: true });
  expect(page.title).toBe("Iron Mist");
});

test("a novel chapter called 'Not found' exists", () => {
  const page = analyse(
    "/novel/iron-mist/chapter-13",
    `<title>Iron Mist - Chapter 13</title><h1>Chapter 13: Not found</h1><article>${paragraphs}</article>`,
  );
  expect(page.missing).toBe(false);
});

test("the address only has an identifier: the link to the work names it", () => {
  const page = analyse(
    "/chapter/0b1e4c7a-aaaa/1",
    `<title>Ch. 7 - Iron Mist</title><a href="/title/99ab-cd/iron-mist">Iron Mist</a>
     <a href="/title/11ab-cd/red-sand">Red Sand</a><div class="reader">${strip(4)}</div>`,
  );
  expect(page).toMatchObject({
    kind: "chapter",
    key: "/99ab-cd/iron-mist",
    chapter: 7,
    title: "Iron Mist",
  });
});

test("a class name on the whole page does not hide its content", () => {
  const page = analyse(
    "/manga/iron-mist/chapter-12",
    `<body class="has-sidebar"><div class="with-sidebar"><h1>Iron Mist - Chapter 12</h1>
     <main>${strip(4)}</main></div></body>`,
  );
  expect(page).toMatchObject({ title: "Iron Mist", pages: 4 });
});

test("no reading area", () => {
  const page = analyse(
    "/manga/iron-mist/chapter-12",
    "<title>Iron Mist Chapter 12</title><p>…</p>",
  );
  expect(page).toMatchObject({ kind: "chapter", hasZone: false, missing: false });
});

describe("missing chapter", () => {
  test("error page", () => {
    const page = analyse(
      "/manga/iron-mist/chapter-12",
      "<title>404 Not Found</title><h1>Page not found</h1>",
    );
    expect(page).toMatchObject({ missing: true, hasZone: false, key: "/iron-mist", title: null });
    // A dead address must not be saved.
    expect(page.chapters).toEqual([]);
  });

  test("a normal status with a message", () => {
    const page = analyse(
      "/manga/iron-mist/chapter-12",
      "<title>Lantern</title><main><p>Ce chapitre n’existe plus.</p></main>",
    );
    expect(page.missing).toBe(true);
  });

  test("chapter 404 exists", () => {
    const page = analyse(
      "/manga/iron-mist/chapter-404",
      `<title>Iron Mist Chapter 404</title><main>${strip(5)}</main>`,
    );
    expect(page).toMatchObject({ missing: false, chapter: 404 });
  });
});

describe("page of a work", () => {
  test("from the texts", () => {
    const page = analyse(
      "/manga/iron-mist/",
      `<title>Read Iron Mist Manga Online</title><meta property="og:image" content="/covers/im.jpg">
       <h1>Iron Mist</h1>
       <div>Status: Completed</div>
       <dl><dt>Alternative titles</dt><dd>Brume de fer; 鉄の霧; Iron Mist</dd></dl>
       <a href="https://anilist.co/manga/4242/Iron-Mist">AniList</a>
       <ul><li><a href="/iron-mist-chapter-1/">Chapter 1</a></li>
       <li><a href="/iron-mist-chapter-2-5/">Chapter 2.5</a></li>
       <li><a href="/red-sand-chapter-90/">Red Sand 90</a></li></ul>`,
    );
    expect(page).toMatchObject({
      kind: "work",
      key: "/iron-mist",
      title: "Iron Mist",
      altTitles: ["Brume de fer", "鉄の霧"],
      cover: "https://lantern.test/covers/im.jpg",
      complete: true,
      total: 2.5,
      chapter: null,
      externalIds: { anilist: "4242" },
    });
    expect(page.chapters).toHaveLength(2);
  });

  test("from the data of an application that has not rendered yet", () => {
    const data = {
      queries: {
        detail: {
          title: "Iron Mist",
          altTitles: ["Brume de fer"],
          status: "releasing",
          poster: { medium: "/c/m.jpg", large: "/c/l.jpg" },
          latestChapter: 77,
          finalChapter: 0,
          links: { al: "https://anilist.co/manga/4242" },
          url: "/title/x7k-iron-mist",
          latestChapterUrl: "/title/x7k-iron-mist/555-chapter-77",
        },
        recommended: [
          {
            title: "Red Sand",
            latestChapter: 300,
            links: { al: "https://anilist.co/manga/1" },
            url: "/title/zz9-red-sand",
          },
        ],
      },
    };
    const page = analyse(
      "/title/x7k-iron-mist",
      `<title>Iron Mist</title><div id="app"></div>
       <script type="application/json">${JSON.stringify(data)}</script>`,
    );
    expect(page).toMatchObject({
      kind: "work",
      key: "/x7k-iron-mist",
      title: "Iron Mist",
      altTitles: ["Brume de fer"],
      cover: "https://lantern.test/c/l.jpg",
      total: 77,
      complete: false,
      externalIds: { anilist: "4242" },
      chapters: [{ n: 77, url: "https://lantern.test/title/x7k-iron-mist/555-chapter-77" }],
    });
  });

  test("without a folder in the address", () => {
    const page = analyse(
      "/iron-mist",
      `<title>Iron Mist</title><h1>Iron Mist</h1><a href="/iron-mist/chapter-1">1</a>
       <a href="/iron-mist/chapter-2">2</a>`,
    );
    expect(page).toMatchObject({ kind: "work", key: "/iron-mist", total: 2 });
  });
});

describe("other pages", () => {
  const cards = `<a href="/manga/iron-mist">Iron Mist</a><a href="/iron-mist-chapter-12">Ch. 12</a>
    <a href="/manga/red-sand">Red Sand</a><a href="/red-sand-chapter-4">Ch. 4</a>`;
  for (const [name, path, html] of [
    ["home", "/", `<title>Lantern Scans</title>${cards}`],
    ["search", "/search?q=iron", `<title>Search</title>${cards}`],
    ["listing", "/manga/", `<title>All manga</title>${cards}`],
    [
      "news",
      "/iron-mist-chapter-12-is-late",
      `<title>Iron Mist chapter 12 is late</title><article>${paragraphs}</article>`,
    ],
    ["category that looks like a work", "/comics/heroes", `<title>Heroes</title>${cards}`],
  ] as const) {
    test(name, () => {
      expect(analyse(path, html)).toMatchObject({ kind: "other", key: null, title: null });
    });
  }
});

test("selectors of the user win", () => {
  const page = analyse(
    "/chapter/998877",
    `<title>Reader</title><a href="/title/iron-mist">Info</a><b class="t">Iron Mist</b>
     <i class="n">No. 31</i><div id="z">${strip(2)}</div>`,
    { title: ".t", chapter: ".n", zone: "#z" },
  );
  expect(page).toMatchObject({ title: "Iron Mist", chapter: 31, key: "/iron-mist", pages: 2 });
  expect(analyse("/manga/a-b/chapter-1", "<p></p>", { title: ":::" }).chapter).toBe(1);
});

test("bad values are dropped, not the page", () => {
  const page = analyse(
    "/manga/iron-mist/chapter-12",
    `<title>Iron Mist Chapter 12</title><meta property="og:image" content="data:image/png;base64,AA">
     <a href="javascript:void(0)">x</a><a href="http://[bad">y</a>`,
  );
  expect(page).toMatchObject({ title: "Iron Mist", cover: null });
});

test("isBetter", () => {
  const before = analyse("/manga/iron-mist/chapter-12", "<p></p>");
  const after = analyse(
    "/manga/iron-mist/chapter-12",
    `<h1>Iron Mist</h1><main>${strip(3)}</main>`,
  );
  expect(isBetter(before, after)).toBe(true);
  expect(isBetter(after, before)).toBe(false);
  expect(isBetter(after, after)).toBe(false);
});
