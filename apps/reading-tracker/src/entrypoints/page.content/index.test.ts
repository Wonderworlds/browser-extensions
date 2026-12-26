import "@/components/test-i18n";
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { ContentScriptContext } from "wxt/utils/content-script-context";
import { analysisSchema, type PageAnalysis } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import script from "./index";
import { happyDom } from "./test-dom";

/** Wiring of the content script, with the answers of the background given by hand. */

let ctx: ContentScriptContext;
let seen: PageAnalysis[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const chapter = (n: number) => `<h1>Iron Mist - Chapter ${n}</h1><main>
  <img data-src="/${n}/1.jpg"><img data-src="/${n}/2.jpg"><img data-src="/${n}/3.jpg"></main>`;

const open = (path: string, html: string) => {
  happyDom.setURL(`https://lantern.test${path}`);
  document.body.innerHTML = html;
};

beforeEach(() => {
  seen = [];
  ctx = new ContentScriptContext("page-test");
  // The fake browser does not say who sends a message: they would all be refused.
  spyOn(messaging, "sendMessage").mockImplementation((async (type: string, data: unknown) => {
    if (type === "page.seen") {
      seen.push(analysisSchema.parse(data));
      return { scrollTo: null, follow: true };
    }
    return type === "page.view" ? { panel: "closed", toast: false } : undefined;
  }) as typeof messaging.sendMessage);
});

afterEach(() => {
  ctx.abort();
  mock.restore();
  document.body.innerHTML = "";
  happyDom.setURL("about:blank");
});

test("tells what the page is, then again when the address changes without loading", async () => {
  open("/manga/iron-mist/chapter-12", chapter(12));
  script.main(ctx);
  script.main(ctx); // Injected twice.
  await sleep(900);
  expect(seen).toHaveLength(1);
  expect(seen[0]).toMatchObject({ key: "/iron-mist", chapter: 12, title: "Iron Mist", pages: 3 });

  open("/manga/iron-mist/chapter-13", chapter(13));
  await sleep(2_500);
  expect(seen.map((page) => page.chapter)).toEqual([12, 13]);
});

test("a page rendered late is sent when it is ready", async () => {
  open("/manga/iron-mist/chapter-12", "<p>Loading</p>");
  script.main(ctx);
  await sleep(700);
  expect(seen).toEqual([]);
  document.body.innerHTML = chapter(12);
  await sleep(900);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.hasZone).toBe(true);
});
