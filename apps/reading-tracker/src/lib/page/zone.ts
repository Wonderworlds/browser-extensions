import { type Address, absoluteUrl, readAddress } from "./address";
import { isAside, queryFirst, textOf } from "./dom";
import { type PageIndicator, pageIndicator } from "./numbers";

/** Finds what is read in a chapter: its images, or its text. */

export interface Zone {
  element: Element;
  /** Pages of the chapter in reading order; empty for a text. */
  images: Element[];
}

const MIN_WIDTH = 280;
const MIN_HEIGHT = 100;
/** An image alone, without a page number, must look like a page. */
const LONE_HEIGHT = 400;
const MIN_TEXT = 600;

const DECORATION =
  /logo|avatar|banner|icon|emoji|gravatar|captcha|sprite|(?:^|[\W_])ads?(?:$|[\W_])/i;
const PAGE_HINT = /page|chapter|chapitre|reader|strip|scan|manga|viewer/i;
const LAZY = ["data-src", "data-lazy-src", "data-original", "data-url", "data-cfsrc"];

interface Size {
  width: number;
  height: number;
}

/** Displayed size, else the file's, else the attributes'. null when nothing is loaded yet. */
export function imageSize(image: Element): Size | null {
  const rect = image.getBoundingClientRect();
  if (rect.width > 2 && rect.height > 2) {
    return { width: rect.width, height: rect.height };
  }
  if (image instanceof HTMLImageElement && image.naturalWidth > 2) {
    return { width: image.naturalWidth, height: image.naturalHeight };
  }
  const width = Number.parseInt(image.getAttribute("width") ?? "", 10);
  const height = Number.parseInt(image.getAttribute("height") ?? "", 10);
  return width > 2 && height > 2 ? { width, height } : null;
}

const describe = (element: Element | null) =>
  `${element?.getAttribute("class") ?? ""} ${element?.id ?? ""}`;

const isLazy = (image: Element) =>
  LAZY.some((name) => image.hasAttribute(name)) || image.getAttribute("loading") === "lazy";

function isBigEnough(image: Element): boolean {
  const size = imageSize(image);
  if (size && size.width >= MIN_WIDTH && size.height >= MIN_HEIGHT) {
    return true;
  }
  const attributes = Number.parseInt(image.getAttribute("width") ?? "", 10);
  if (attributes >= MIN_WIDTH) {
    return true;
  }
  // A placeholder: the real image comes when the user scrolls.
  const waiting =
    isLazy(image) &&
    (!size || !(image instanceof HTMLImageElement) || image.naturalWidth <= 2 || !image.complete);
  const named = PAGE_HINT.test(
    `${describe(image)} ${describe(image.parentElement)} ${image.getAttribute("alt") ?? ""}`,
  );
  return waiting ? !size || named || LAZY.some((name) => image.hasAttribute(name)) : !size && named;
}

/** A link around a page of the reader leads to the same work; around a cover, to another one. */
function isInForeignLink(image: Element, base: string, here: Address): boolean {
  const href = image.closest("a[href]")?.getAttribute("href");
  const url = absoluteUrl(href, base);
  if (!href || !url) {
    return false;
  }
  const to = readAddress(url);
  return to.kind !== "chapter" || to.key !== here.key;
}

function isPage(image: Element, base: string, here: Address): boolean {
  return (
    !DECORATION.test(`${describe(image)} ${image.getAttribute("src")?.slice(0, 500) ?? ""}`) &&
    !isAside(image, "header") &&
    !isInForeignLink(image, base, here) &&
    isBigEnough(image)
  );
}

/** The deepest element that contains most of `items`. */
function commonContainer(items: readonly Element[], root: Element): Element {
  const counts = new Map<Element, number>();
  for (const item of items) {
    for (let e = item.parentElement; e && root.contains(e); e = e.parentElement) {
      counts.set(e, (counts.get(e) ?? 0) + 1);
    }
  }
  let best = root;
  for (const [element, count] of counts) {
    if (count >= items.length * 0.8 && best.contains(element)) {
      best = element;
    }
  }
  return best;
}

function findImages(doc: Document, root: Element, base: string, here: Address): Zone | null {
  const images = [...root.querySelectorAll("img, canvas")].filter((i) => isPage(i, base, here));
  const [first] = images;
  if (!first) {
    return null;
  }
  if (images.length === 1) {
    const tall = (imageSize(first)?.height ?? 0) >= LONE_HEIGHT;
    return tall || findIndicator(doc, here.chapter)
      ? { element: first.parentElement ?? root, images }
      : null;
  }
  const element = commonContainer(images, root);
  return { element, images: images.filter((image) => element.contains(image)) };
}

const ownText = (element: Element) =>
  [...element.childNodes]
    .filter((node) => node.nodeType === 3)
    .reduce((sum, node) => sum + (node.textContent ?? "").trim().length, 0);

function findText(root: Element): Zone | null {
  const lengths = new Map<Element, number>();
  const add = (element: Element | null, length: number) => {
    if (element) {
      lengths.set(element, (lengths.get(element) ?? 0) + length);
    }
  };
  for (const element of root.querySelectorAll("p, div, article, section")) {
    const isParagraph = element.tagName === "P";
    const length = isParagraph ? textOf(element, 100_000).length : ownText(element);
    if (length > 0 && !isAside(element, "header")) {
      // Paragraphs count for their block and, less, for the block around it.
      const block = isParagraph ? element.parentElement : element;
      add(block, length);
      add(block?.parentElement ?? null, length * 0.75);
    }
  }
  const [best] = [...lengths].toSorted(([, a], [, b]) => b - a);
  return best && best[1] >= MIN_TEXT ? { element: best[0], images: [] } : null;
}

/** Reading area of a chapter. `selector`: the one targeted by the user. */
export function findZone(
  doc: Document,
  base: string,
  here: Address,
  selector?: string,
): Zone | null {
  const chosen = queryFirst(doc, selector);
  if (chosen) {
    const images = [...chosen.querySelectorAll("img, canvas")].filter(isBigEnough);
    const own = chosen.matches("img, canvas") ? [chosen] : images;
    return { element: chosen, images: own };
  }
  const { body } = doc;
  return body ? (findImages(doc, body, base, here) ?? findText(body)) : null;
}

export interface FoundIndicator extends PageIndicator {
  element: Element;
}

/** Reads "3 / 20" in an element, or the choice of a `<select>` of pages. */
export function readIndicator(element: Element, chapter: number | null): PageIndicator | null {
  if (element instanceof HTMLSelectElement) {
    const { options } = element;
    const isPages = [...options].every((option, i) => {
      const match = /^(?:page\s*)?(\d+)(?:\s*\/\s*\d+)?$/i.exec(textOf(option, 40));
      return match !== null && Number(match[1]) === i + 1;
    });
    // A list of chapters can also be 1, 2, 3: its values are addresses of chapters.
    const isChapters = [...options].some((o) => /chap|\/ch/i.test(o.value));
    const named = /page/i.test(`${describe(element)} ${element.getAttribute("name") ?? ""}`);
    const sure = named || /page/i.test(textOf(options[0], 40));
    return isPages && !isChapters && sure && options.length > 1
      ? { page: element.selectedIndex + 1, pages: options.length, named: true }
      : null;
  }
  const found = pageIndicator(textOf(element, 40));
  // "12 / 140" in chapter 12 is probably the counter of chapters.
  return found && (found.named || found.page !== chapter) ? found : null;
}

/** Number of the displayed page, written by the reader. */
export function findIndicator(doc: Document, chapter: number | null): FoundIndicator | null {
  let unnamed: FoundIndicator | null = null;
  for (const element of doc.querySelectorAll(
    "select, span, div, p, button, li, b, strong, output",
  )) {
    const isSelect = element.tagName === "SELECT";
    if (!isSelect && (element.childElementCount > 4 || element.closest("[class*=comment], a"))) {
      continue;
    }
    const found = readIndicator(element, chapter);
    if (found?.named) {
      return { ...found, element };
    }
    unnamed ??= found && { ...found, element };
  }
  return unnamed;
}

const ERROR_404 =
  /^(?:oops\W*)?(?:error|erreur)?\s*404\b|\b404\s*[-|:–]?\s*(?:error|page|not|erreur)|(?:error|erreur)\s*404/i;
const NOT_FOUND =
  /not found|introuvable|n['’]existe (?:pas|plus)|no longer (?:available|exists?)|do(?:es)?(?:n['’]t| not) exist|has been (?:removed|deleted)|a été supprimée?|non trouvée?/i;

/**
 * The page says that it does not exist. `hasText`: it has a long text, whose title can contain
 * "not found"; only an explicit error counts then.
 */
export function saysNotFound(doc: Document, hasText = false): boolean {
  const says = (text: string) => ERROR_404.test(text) || (!hasText && NOT_FOUND.test(text));
  const headings = [...doc.querySelectorAll("h1, h2")].slice(0, 5).map((h) => textOf(h));
  if ([doc.title, ...headings].some(says)) {
    return true;
  }
  const body = textOf(doc.querySelector("main") ?? doc.body, 500);
  return body.length > 0 && body.length < 400 && says(body);
}
