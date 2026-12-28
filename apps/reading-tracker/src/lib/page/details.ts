import { fold } from "../text";
import { imageUrl, isAside, metaContent, textOf } from "./dom";

/** Facts written on the page of a work: status, other titles, cover. */

const COMPLETE =
  /^(?:completed?|finished|ended|termine|terminee?s?|fini|finie|acheve|achevee|complet)\b/;
const ONGOING =
  /^(?:on-?going|releasing|publishing|updating|en cours|hiatus|on hold|en pause|dropped|cancell?ed|discontinued|abandonnee?|annulee?)\b/;

/** true for "Completed" or "Terminé", false for "Ongoing", null when unknown. */
export function isComplete(status: string | null): boolean | null {
  const text = fold(status ?? "").trim();
  return COMPLETE.test(text) ? true : ONGOING.test(text) ? false : null;
}

const LABELS = "dt, th, td, b, strong, span, div, h3, h4, h5, h6, p, li, label";

/** Value written after a label: "Status: Ongoing", "<dt>Status</dt><dd>Ongoing</dd>". */
function labelled(doc: Document, label: RegExp, maxValue: number): string | null {
  for (const element of doc.querySelectorAll(LABELS)) {
    // Cheap test first: big containers cannot be a label.
    if (element.childElementCount > 40 || element.closest("select")) {
      continue;
    }
    const text = textOf(element, maxValue + 100);
    const match = label.exec(fold(text));
    if (!match || isAside(element)) {
      continue;
    }
    const own = text.slice(match[0].length).replace(/^[\s:：-]+/, "");
    const value = own || textOf(element.nextElementSibling, maxValue + 100);
    if (value && value.length <= maxValue) {
      return value;
    }
  }
  return null;
}

const STATUS_LABEL = /^(?:status|statut|etat|publication(?: status)?)(?![\p{L}])\s*:?/u;
const ALT_LABEL =
  /^(?:alternative(?: titles?| names?)?(?:\(s\))?|alt(?:ernate)? (?:titles?|names?)|other names?|associated names|synonyms?|autres? (?:noms?|titres?)|titres? alternatifs?|noms? alternatifs?)(?![\p{L}])\s*:?/u;

export const pageStatus = (doc: Document): boolean | null =>
  isComplete(labelled(doc, STATUS_LABEL, 40));

export function pageAltTitles(doc: Document): string[] {
  const styled = doc.querySelector("[class*=alt-title], [class*=alternative], [class*=other-name]");
  const value = labelled(doc, ALT_LABEL, 1_500) ?? textOf(styled, 1_500);
  // A comma can belong to a title: only used when nothing else separates them.
  const separator = /[;•|\n]|\s\/\s/.test(value) ? /[;•|\n]|\s\/\s/ : /,\s/;
  return value.split(separator).map((title) => title.trim());
}

const NOT_A_COVER = /logo|default|placeholder|favicon|avatar|banner|no-?image|\/icons?\//i;

export function pageCover(doc: Document, base: string, title: string | null): string | null {
  const accept = (url: string | null) => (url && !NOT_A_COVER.test(url) ? url : null);
  const wanted = title ? fold(title) : null;
  const images = [...doc.querySelectorAll("img")].filter((image) => !isAside(image));
  const named = images.find((image) => wanted && fold(image.alt).startsWith(wanted));
  const styled = doc.querySelector(
    "[class*=cover] img, img[class*=cover], [class*=poster] img, img[class*=poster], .summary_image img, .thumb img",
  );
  return (
    accept(metaImage(doc, base)) ??
    accept(imageUrl(named ?? null, base)) ??
    accept(styled && isAside(styled) ? null : imageUrl(styled, base))
  );
}

export function metaImage(doc: Document, base: string): string | null {
  const content = metaContent(doc, "og:image") ?? metaContent(doc, "twitter:image");
  try {
    return content ? new URL(content, base).href : null;
  } catch {
    return null;
  }
}
