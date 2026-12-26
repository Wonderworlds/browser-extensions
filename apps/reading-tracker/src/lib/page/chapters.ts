import type { KnownChapter } from "../model";
import { absoluteUrl, readAddress } from "./address";
import { isAside, type PageLink, textOf } from "./dom";
import { chapterInText } from "./numbers";

export interface ChapterList {
  chapters: KnownChapter[];
  /** Numbers of a real list (not only the previous and next buttons), addresses or not. */
  numbers: number[];
}

/** Below, the numbers are those of navigation buttons: the last chapter is not known. */
const REAL_LIST = 4;

interface OptionChapter {
  n: number;
  /** null when the value is only an identifier. */
  url: string | null;
}

/** `<option value="/manga/x/chapter-3">Chapter 3</option>`; the value can be an identifier. */
function fromOption(option: Element, base: string, key: string | null): OptionChapter | null {
  const value = option.getAttribute("data-url") ?? option.getAttribute("value");
  const url = /^(?:https?:\/)?\//.test(value ?? "") ? absoluteUrl(value, base) : null;
  const address = url ? readAddress(url) : null;
  if (address?.key && address.key !== key) {
    return null;
  }
  const n = address?.chapter ?? chapterInText(textOf(option, 200));
  return n === null ? null : { n, url: address?.kind === "chapter" ? url : null };
}

function fromLinks(links: readonly PageLink[], key: string | null): KnownChapter[] {
  return links.flatMap(({ element, url, address }) => {
    if (address.kind !== "chapter") {
      return [];
    }
    if (address.key !== null && address.key === key) {
      const n = address.chapter ?? chapterInText(textOf(element, 200));
      return n === null ? [] : [{ n, url }];
    }
    // "/chapter/3f2c-uuid": the number is in the text, the work is the one of the page.
    const n = address.key === null && key !== null ? chapterInText(textOf(element, 200)) : null;
    return n === null || isAside(element) ? [] : [{ n, url }];
  });
}

export interface ChapterSources {
  doc: Document;
  base: string;
  key: string | null;
  links: readonly PageLink[];
  /** Addresses found in the data of the page. */
  urls: readonly string[];
  isWorkPage: boolean;
}

/** Chapters of this work only, without duplicates, sorted. */
export function readChapters(sources: ChapterSources): ChapterList {
  const { doc, base, key, links, urls, isWorkPage } = sources;
  const options = [...doc.querySelectorAll("select option")]
    .map((option) => fromOption(option, base, key))
    .filter((option) => option !== null);
  const linked = options.flatMap(({ n, url }) => (url ? [{ n, url }] : []));
  const embedded = urls.flatMap((url) => {
    const address = readAddress(url);
    return key !== null && address.key === key && address.chapter !== null
      ? [{ n: address.chapter, url }]
      : [];
  });
  const byNumber = new Map<number, KnownChapter>();
  for (const chapter of [...fromLinks(links, key), ...linked, ...embedded]) {
    if (!byNumber.has(chapter.n)) {
      byNumber.set(chapter.n, chapter);
    }
  }
  const chapters = [...byNumber.values()].toSorted((a, b) => a.n - b.n).slice(-5_000);
  const numbers = [...new Set([...byNumber.keys(), ...options.map(({ n }) => n)])];
  // On the page of the work, "first" and "last chapter" buttons are enough.
  const known = numbers.length >= (isWorkPage ? 2 : REAL_LIST);
  return { chapters, numbers: known ? numbers : [] };
}
