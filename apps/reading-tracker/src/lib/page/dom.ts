import { type Address, absoluteUrl, readAddress } from "./address";

/** Small helpers to read a document that is not trusted and may still be loading. */

export const textOf = (element: Element | null | undefined, max = 500): string =>
  (element?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Selectors come from the user's picks: an invalid one finds nothing. */
export function queryFirst(root: ParentNode, selector: string | undefined): Element | null {
  try {
    return selector ? root.querySelector(selector) : null;
  } catch {
    return null;
  }
}

export const metaContent = (doc: Document, name: string): string | null =>
  doc
    .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
    ?.getAttribute("content")
    ?.trim() || null;

export interface PageLink {
  element: Element;
  url: string;
  address: Address;
}

/** Links of the page to the same site, with what their address says. */
export function pageLinks(root: ParentNode, base: string): PageLink[] {
  const { origin } = new URL(base);
  const found: PageLink[] = [];
  for (const element of root.querySelectorAll("a[href]")) {
    const url = absoluteUrl(element.getAttribute("href"), base);
    if (url?.startsWith(`${origin}/`)) {
      found.push({ element, url, address: readAddress(url) });
    }
  }
  return found;
}

/** Parts of a page that are not about its main subject. */
const ASIDE =
  "nav, footer, aside, [role=navigation], [role=complementary], [class*=sidebar], [class*=recommend], [class*=related], [class*=comment], [id*=comment], [id*=sidebar]";

const SURE_ASIDE = "nav, footer, aside, header, [role=navigation], [role=complementary]";

/**
 * `element` is in such a part. The names are only hints: a class such as "has-sidebar" on an
 * element that holds the main content says nothing.
 */
export function isAside(element: Element, more = ""): boolean {
  const parts = more ? `${ASIDE}, ${more}` : ASIDE;
  let part = element.closest(parts);
  while (part) {
    const isSure = part.matches(SURE_ASIDE);
    if (isSure || (!part.matches("html, body, main") && !part.querySelector("h1, main"))) {
      return true;
    }
    part = part.parentElement?.closest(parts) ?? null;
  }
  return false;
}

const IMAGE_ATTRIBUTES = [
  "data-src",
  "data-lazy-src",
  "data-original",
  "data-url",
  "data-cfsrc",
  "src",
];

/** Address of an image, the real one when it is loaded later. */
export function imageUrl(image: Element | null, base: string): string | null {
  for (const name of IMAGE_ATTRIBUTES) {
    const url = absoluteUrl(image?.getAttribute(name)?.trim(), base);
    if (url) {
      return url;
    }
  }
  return null;
}
