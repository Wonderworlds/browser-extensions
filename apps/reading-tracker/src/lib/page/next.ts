import { fold } from "../text";
import { absoluteUrl, readAddress } from "./address";
import { isAside, textOf } from "./dom";
import { CHAPTER_WORD } from "./numbers";

/**
 * Recognises the control of the site that leads to the next chapter.
 *
 * `sure`: the click means that the chapter is finished. `maybe`: "Next" or "›" alone can also be
 * the next page; only a change to a later chapter confirms it.
 */
export type NextControl = "sure" | "maybe" | null;

const CONTROL =
  'a, button, [role=button], [role=link], input[type=button], [class~="next"], [class*="next-"], [class*="-next"], [class*="next_"], [class*="_next"], [id*="next"]';
const LIST =
  "select, option, [role=listbox], [role=menu], [role=option], [role=menuitem], [role=combobox]";
const OTHER_ZONE = "[class*=carousel], [class*=swiper], [class*=slider], [class*=slick]";

const NEXT_START =
  /^(?:go to |aller au |passer au |lire (?:le |l')?|read )?(?:the )?(?:next|suivante?)(?!\p{L})/u;
const NEXT_CHAPTER = new RegExp(
  `(?<!\\p{L})(?:next\\s+${CHAPTER_WORD}|${CHAPTER_WORD}\\s+suivante?|nextchap(?:ter)?)(?!\\p{L})`,
  "u",
);
const NEXT_ARROW = /^[^\p{L}\p{N}]*[»›→>⟩▶⏭][^\p{L}\p{N}]*$/u;
const PREVIOUS = /(?<!\p{L})(?:prev|previous|precedente?|back|retour)(?!\p{L})|[«‹←<⟨◀⏮]/u;
const NOT_A_CHAPTER =
  /(?<!\p{L})(?:pages?|images?|slides?|photos?|panels?|volumes?|tomes?|comments?|reviews?|series|works?|oeuvres?|articles?|posts?)(?!\p{L})/u;

const isDisabled = (element: Element) =>
  element.hasAttribute("disabled") ||
  element.getAttribute("aria-disabled") === "true" ||
  /(?:^|\s)(?:is-)?disabled(?:\s|$)/.test(element.getAttribute("class") ?? "");

interface Labels {
  texts: string[];
  /** Class and identifier, as words. */
  marks: string;
  relNext: boolean;
}

function labelsOf(control: Element): Labels {
  const image = control.querySelector("img, svg");
  const texts = [
    control.getAttribute("aria-label"),
    control.getAttribute("title"),
    control.getAttribute("value"),
    image?.getAttribute("alt"),
    image?.getAttribute("aria-label"),
    textOf(control, 200),
  ]
    .map((text) => fold(text ?? "").trim())
    .filter((text) => text !== "" && text.length <= 80);
  const marks = `${control.getAttribute("class") ?? ""} ${control.id}`
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ");
  return {
    texts,
    marks: fold(marks),
    relNext: (control.getAttribute("rel") ?? "").split(/\s+/).includes("next"),
  };
}

const has = (texts: readonly string[], pattern: RegExp) => texts.some((text) => pattern.test(text));

/** "Next", an arrow, or a class that says so, and nothing that says "previous". */
function pointsNext({ texts, marks, relNext }: Labels): boolean {
  if (has(texts, PREVIOUS)) {
    return false;
  }
  return (
    relNext ||
    has(texts, NEXT_START) ||
    has(texts, NEXT_CHAPTER) ||
    has(texts, NEXT_ARROW) ||
    (/(?<!\p{L})next/u.test(marks) && !PREVIOUS.test(marks))
  );
}

/** What the words of the control say, when its address says nothing. */
function fromLabels({ texts, marks }: Labels): NextControl {
  if (has(texts, NEXT_CHAPTER)) {
    return "sure";
  }
  if (has([...texts, marks], NOT_A_CHAPTER)) {
    return null;
  }
  return NEXT_CHAPTER.test(marks) ? "sure" : "maybe";
}

export function nextControl(target: Element, pageUrl: string): NextControl {
  const control = target.closest(CONTROL);
  if (!control || target.closest(LIST) || isDisabled(control)) {
    return null;
  }
  const labels = labelsOf(control);
  if (!pointsNext(labels)) {
    return null;
  }
  const here = readAddress(pageUrl);
  const url = absoluteUrl(control.closest("a")?.getAttribute("href"), pageUrl);
  const to = url ? readAddress(url) : null;
  if (to?.kind === "work" || (to?.key && here.key !== null && to.key !== here.key)) {
    return null;
  }
  // The address decides: another chapter, or the next page of the same one.
  if (to && to.chapter !== null && here.chapter !== null) {
    return to.chapter > here.chapter ? "sure" : null;
  }
  const said = labels.relNext && to?.kind === "chapter" ? "sure" : fromLabels(labels);
  return said === "maybe" && isAside(control, OTHER_ZONE) ? null : said;
}
