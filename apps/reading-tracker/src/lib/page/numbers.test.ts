import { expect, test } from "bun:test";
import { chapterInText, firstNumber, pageIndicator, progressInText } from "./numbers";

test("chapterInText needs a word for chapter", () => {
  expect(chapterInText("Iron Mist - Chapter 12: The 3 lanterns")).toBe(12);
  expect(chapterInText("Vol. 2 Ch. 15.5")).toBe(15.5);
  expect(chapterInText("Chapitre n° 7")).toBe(7);
  expect(chapterInText("Épisode 12,5")).toBe(12.5);
  expect(chapterInText("Volume 3")).toBeNull();
  expect(chapterInText("Watch 12")).toBeNull();
  expect(chapterInText("Chapter 2024123")).toBeNull();
});

test("firstNumber", () => {
  expect(firstNumber("Vol. 2 Chapter 15")).toBe(15);
  expect(firstNumber("140 chapters")).toBe(140);
  expect(firstNumber("none")).toBeNull();
});

test("progressInText", () => {
  expect(progressInText("Ch. 12 / 140")).toEqual({ read: 12, total: 140 });
  expect(progressInText("Read 12 of 77")).toEqual({ read: 12, total: 77 });
  expect(progressInText("Lu 12 sur 77")).toEqual({ read: 12, total: 77 });
  expect(progressInText("12 / ?")).toEqual({ read: 12, total: null });
  expect(progressInText("Last read: Chapter 12")).toEqual({ read: 12, total: null });
  expect(progressInText("Read 3 days ago")).toEqual({ read: null, total: null });
  // The newest chapter of the site, not what the user read.
  expect(progressInText("Chapter 77")).toEqual({ read: null, total: 77 });
  expect(progressInText("Added 12/05/2024")).toEqual({ read: null, total: null });
});

test("pageIndicator", () => {
  expect(pageIndicator("Page 3 / 20")).toEqual({ page: 3, pages: 20, named: true });
  expect(pageIndicator("3/20")).toEqual({ page: 3, pages: 20, named: false });
  expect(pageIndicator("3 sur 20")?.pages).toBe(20);
  expect(pageIndicator("Ch. 12 / 140")).toBeNull();
  expect(pageIndicator("21 / 20")).toBeNull();
});
