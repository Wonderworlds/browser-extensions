import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { ContentScriptContext } from "wxt/utils/content-script-context";
import type { Reading } from "@/lib/page/follow";
import { createFollower } from "./follower";

/** happy-dom has no layout: the boxes are given by hand. `scrolled` moves them. */
let scrolled = 0;
let ctx: ContentScriptContext;
let sent: [url: string, reading: Reading, end: boolean][] = [];

const HEIGHT = window.innerHeight;
const place = (element: Element, top: number, height: number) => {
  element.getBoundingClientRect = () => new DOMRect(0, top - scrolled, height && 800, height);
};

function strip(count: number, height: number) {
  document.body.innerHTML = `<main>${'<canvas class="page"></canvas>'.repeat(count)}</main>`;
  const element = document.querySelector("main") ?? document.body;
  const images = [...element.children];
  images.forEach((image, i) => {
    place(image, i * height, height);
  });
  place(element, 0, count * height);
  return { element, images };
}

const follow = (zone: { element: Element; images: Element[] }) => {
  const follower = createFollower(ctx, {
    findZone: () => null,
    onProgress: (...args) => sent.push(args),
  });
  follower.setChapter({ url: "https://a.test/1", identity: "a 1", number: 1, zone });
  follower.setEnabled(true);
  return follower;
};

const scroll = (to: number) => {
  scrolled = to;
  document.dispatchEvent(new Event("scroll"));
};

beforeEach(() => {
  jest.useFakeTimers();
  ctx = new ContentScriptContext("follower-test");
  scrolled = 0;
  sent = [];
});

afterEach(() => {
  ctx.abort();
  jest.useRealTimers();
  document.body.innerHTML = "";
});

test("opening a chapter sends nothing: a saved position is not lost", () => {
  follow(strip(10, HEIGHT));
  jest.advanceTimersByTime(10_000);
  expect(sent).toEqual([]);
});

test("the page follows the scrolling, at most every two seconds", () => {
  follow(strip(10, HEIGHT));
  for (let i = 1; i <= 8; i += 1) {
    scroll(i * HEIGHT * 0.5);
    jest.advanceTimersByTime(500);
  }
  expect(sent.length).toBeGreaterThanOrEqual(2);
  expect(sent.length).toBeLessThanOrEqual(3);
  expect(sent.every(([, , end]) => !end)).toBe(true);
  jest.advanceTimersByTime(3_000);
  expect(sent.at(-1)?.[1]).toMatchObject({ page: 5, pages: 10 });
});

test("the end is sent once", () => {
  follow(strip(4, HEIGHT));
  scroll(HEIGHT * 3);
  jest.advanceTimersByTime(3_000);
  scroll(HEIGHT);
  jest.advanceTimersByTime(3_000);
  scroll(HEIGHT * 3);
  jest.advanceTimersByTime(3_000);
  expect(sent.filter(([, , end]) => end)).toHaveLength(1);
  expect(sent.at(-1)?.[2]).toBe(true);
});

test("a chapter shorter than the window needs a few seconds", () => {
  follow(strip(2, HEIGHT / 4));
  jest.advanceTimersByTime(3_000);
  expect(sent).toEqual([]);
  jest.advanceTimersByTime(3_000);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.[2]).toBe(true);
});

test("one page at a time", () => {
  const { element, images } = strip(3, HEIGHT / 2);
  const show = (index: number) =>
    images.forEach((image, i) => {
      place(image, 0, i === index ? HEIGHT / 2 : 0);
    });
  show(0);
  follow({ element, images });
  jest.advanceTimersByTime(6_000);
  expect(sent).toEqual([]);
  show(1);
  jest.advanceTimersByTime(3_000);
  expect(sent.at(-1)?.[1]).toMatchObject({ page: 2, pages: 3 });
  show(2);
  jest.advanceTimersByTime(3_000);
  expect(sent.at(-1)?.[2]).toBe(true);
});

test("nothing is sent while the extension scrolls or is not following", () => {
  const follower = follow(strip(10, HEIGHT));
  follower.setHeld(true);
  scroll(HEIGHT * 5);
  jest.advanceTimersByTime(3_000);
  follower.setHeld(false);
  jest.advanceTimersByTime(3_000);
  follower.setEnabled(false);
  scroll(HEIGHT * 6);
  jest.advanceTimersByTime(3_000);
  expect(sent).toEqual([]);
});

test("flush sends the last position not sent yet", () => {
  const follower = follow(strip(10, HEIGHT));
  scroll(HEIGHT);
  jest.advanceTimersByTime(300);
  sent = [];
  scroll(HEIGHT * 4);
  jest.advanceTimersByTime(300);
  scroll(HEIGHT * 4);
  follower.flush();
  expect(sent.at(-1)?.[1].page).toBe(5);
});
