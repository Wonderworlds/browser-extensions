import { type ScannedList, type ScannedWork, scannedListSchema, type WorkState } from "../model";
import { fold } from "../text";
import { pageUrl } from "./analyse";
import { cardAuthors, cardStates } from "./cards";
import { imageUrl, isAside, metaContent, type PageLink, pageLinks, textOf } from "./dom";
import { progressInText } from "./numbers";
import { cleanTitle, type SiteNames, slugScore, withoutLabel, withoutLabels } from "./titles";

/** Reads the lists of works that a page displays, to import a reading list. */

const STATES: readonly [WorkState, RegExp][] = [
  ["done", /^(?:completed?|finished|read(?! later)|termine(?:e|s|es)?|fini(?:e|s|es)?|lue?s?)\b/],
  [
    "paused",
    /^(?:on[- ]hold|paused?|dropped|en pause|en attente|abandonne(?:e|s|es)?|arrete(?:e|s|es)?|stopped)\b/,
  ],
  [
    "todo",
    /^(?:plan(?:ned|ning)?(?: to read)?|to read|want to read|read later|a lire|a commencer|prevus?|wish ?list|a suivre)\b/,
  ],
  [
    "reading",
    /^(?:(?:currently )?reading|re-?reading|en cours|lecture en cours|follow(?:ed|ing)|suivis?|continue)\b/,
  ],
];

/** State of the works of a list, from its name; null when the name does not say. */
export function stateOfName(name: string): WorkState | null {
  const text = fold(name).trim();
  return STATES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

const SUGGESTIONS =
  /recommend|recommand|popular|populaire|trending|tendance|similar|similaire|related|you (?:may|might)|vous aimerez|suggest|latest|dernieres|nouveaut|new release|top \d|most viewed|ranking/;

const HEADING = /^H[1-6]$/;

interface Card {
  element: Element;
  key: string;
  links: PageLink[];
}

/** "Completed" above a list of one work: this element is the list, not the card. */
const hasListHeading = (element: Element) =>
  [...element.children].some((e) => HEADING.test(e.tagName) && stateOfName(textOf(e, 200)));

/** The biggest element around a link that only contains links to the same work. */
function cardOf(link: PageLink, keysIn: (element: Element) => number): Element {
  let card = link.element;
  for (let parent = card.parentElement; parent; parent = parent.parentElement) {
    const isPage = parent.tagName === "BODY" || parent.tagName === "MAIN";
    if (isPage || keysIn(parent) > 1 || hasListHeading(parent)) {
      break;
    }
    card = parent;
  }
  return card;
}

function findCards(links: readonly PageLink[]): Card[] {
  const keys = new Map<Element, Set<string>>();
  for (const { element, address } of links) {
    for (let e: Element | null = element; e; e = e.parentElement) {
      keys.set(e, (keys.get(e) ?? new Set()).add(address.key ?? ""));
    }
  }
  const cards = new Map<Element, Card>();
  for (const link of links) {
    const element = cardOf(link, (e) => keys.get(e)?.size ?? 0);
    const card = cards.get(element) ?? { element, key: link.address.key ?? "", links: [] };
    card.links.push(link);
    cards.set(element, card);
  }
  return [...cards.values()];
}

/** Text of an element, its parts separated: "Iron Mist" and "Ch. 12" must not touch. */
function spacedText(element: Element, max = 600): string {
  const parts: string[] = [];
  const visit = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        parts.push(child.textContent ?? "");
      } else if (!/^(?:SCRIPT|STYLE|SELECT|SVG)$/i.test(child.nodeName)) {
        visit(child);
      }
    }
  };
  visit(element);
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Text of the cell of a title, without the name of the column that it can hold. */
function unlabelledText(element: Element | null): string {
  if (!element?.querySelector("label, dt")) {
    return textOf(element);
  }
  const copy = element.cloneNode(true) as Element;
  for (const label of copy.querySelectorAll("label, dt")) {
    label.remove();
  }
  return textOf(copy) || textOf(element);
}

function titleOfCard(card: Card, site: SiteNames): string | null {
  const heading = card.element.querySelector("h2, h3, h4, h5, h6, [class*=title]");
  const candidates = [
    unlabelledText(heading),
    ...card.links.flatMap(({ element }) => [element.getAttribute("title"), textOf(element)]),
    card.element.querySelector("img")?.getAttribute("alt"),
  ]
    .map((text) => cleanTitle(text, site))
    .filter((title) => title !== null);
  // The address tells the title from the other texts of the card.
  const title =
    candidates.find((text) => slugScore(text, card.key) >= 0.6) ?? candidates[0] ?? null;
  // "Title Iron Mist": the cell of a table with its label, hidden or not. A link has the title alone.
  const alone = title && withoutLabel(title);
  return alone && candidates.some((text) => fold(text) === fold(alone)) ? alone : title;
}

/** "Continue" leads to the last read chapter, a plain "Chapter 77" to the newest one. */
function readChapterLink(card: Card, links: readonly PageLink[]): number | null {
  const link = links.find(
    ({ element, address }) =>
      address.key === card.key &&
      address.chapter !== null &&
      card.element.contains(element) &&
      /^(?:continue|resume|continuer|reprendre)/.test(fold(textOf(element))),
  );
  return link?.address.chapter ?? null;
}

function toWork(card: Card, chapters: PageLink[], base: string, site: SiteNames) {
  const title = titleOfCard(card, site);
  const url = card.links[0]?.url;
  if (!title || !url) {
    return null;
  }
  // The digits of the title are not a progress ("Room 12 / 14").
  const text = spacedText(card.element).replaceAll(title, " ");
  const progress = progressInText(text);
  return {
    title,
    key: card.key,
    url,
    cover: imageUrl(card.element.querySelector("img"), base),
    read: progress.read ?? readChapterLink(card, chapters),
    total: progress.total,
    authors: cardAuthors(card.element, title),
    state: null,
  } satisfies ScannedWork;
}

/** Heading that precedes a list, the closest one. */
function headingOf(list: Element): Element | null {
  for (let e: Element | null = list; e && e.tagName !== "BODY"; e = e.parentElement) {
    for (let s = e.previousElementSibling; s; s = s.previousElementSibling) {
      const heading = s.matches("h1, h2, h3, h4, h5, h6")
        ? s
        : [...s.querySelectorAll("h1, h2, h3, h4, h5, h6")].at(-1);
      // The titles of the works of another list are not a heading of this one.
      if (heading && !heading.closest("a, li, article") && !heading.querySelector("a")) {
        return heading;
      }
    }
  }
  return null;
}

const ACTIVE_TAB = [
  "[role=tab][aria-selected=true]",
  "[class*=tab] [aria-current]:not([aria-current=false])",
  "[class*=tab] .active, [class*=tab] .is-active, [class*=tab].active, [class*=tab].is-active",
  "[class*=filter] .active, [class*=filter] [aria-pressed=true]",
];

function activeTab(doc: Document): string | null {
  const names = ACTIVE_TAB.flatMap((selector) => [...doc.querySelectorAll(selector)])
    .map((tab) => textOf(tab, 100))
    .filter((name) => name !== "");
  return names.find((name) => stateOfName(name) !== null) ?? names[0] ?? null;
}

/** "Completed (12)" -> "Completed". */
const withoutCount = (name: string) => name.replace(/[\s([]*\d+[\s)\]]*$/, "").trim();

function nameOf({ parent: list, heading: own }: Group, doc: Document): string {
  const closest = own ?? headingOf(list);
  const heading = closest ? textOf(closest, 200) : "";
  const says = (text: string) => stateOfName(text) !== null || SUGGESTIONS.test(fold(text));
  // The main title names the page ("Followed titles"): the active tab is more precise.
  if (closest?.tagName !== "H1" && says(heading)) {
    return withoutCount(heading);
  }
  // A page can have several tab panels, all in the document.
  const label = list.closest("[role=tabpanel]")?.getAttribute("aria-labelledby");
  const panel = label ? textOf(doc.getElementById(label), 100) : "";
  const tab = panel || (activeTab(doc) ?? "");
  return withoutCount(says(tab) || !heading ? tab : heading);
}

interface Group {
  parent: Element;
  /** Heading between the cards of the same parent. */
  heading: Element | null;
  cards: Card[];
}

/** Cards with the same parent, below the same heading. */
function groupCards(cards: readonly Card[]): Group[] {
  const byElement = new Map(cards.map((card) => [card.element, card]));
  const parents = new Set(cards.flatMap(({ element }) => element.parentElement ?? []));
  return [...parents]
    .flatMap((parent) => groupsIn(parent, byElement))
    .filter((group) => group.cards.length > 0);
}

function groupsIn(parent: Element, cards: ReadonlyMap<Element, Card>): Group[] {
  let group: Group = { parent, heading: null, cards: [] };
  const groups = [group];
  for (const child of parent.children) {
    if (HEADING.test(child.tagName)) {
      group = { parent, heading: child, cards: [] };
      groups.push(group);
    }
    const card = cards.get(child);
    if (card) {
      group.cards.push(card);
    }
  }
  return groups;
}

export function scanLists(doc: Document, href: string): ScannedList[] {
  try {
    return readLists(doc, pageUrl(href));
  } catch {
    return [];
  }
}

function readLists(doc: Document, base: string): ScannedList[] {
  const site = { name: metaContent(doc, "og:site_name"), host: new URL(base).hostname };
  const links = pageLinks(doc, base).filter(
    ({ element }) => !isAside(element, "header, [class*=menu], [class*=breadcrumb]"),
  );
  const works = links.filter(({ address }) => address.kind === "work" && address.key !== null);
  const chapters = links.filter(({ address }) => address.kind === "chapter");
  const byName = new Map<string, ScannedList>();
  for (const group of groupCards(findCards(works))) {
    const { cards } = group;
    const name = nameOf(group, doc);
    const state = stateOfName(name);
    // One link alone is a list only if its heading says so.
    if (SUGGESTIONS.test(fold(name)) || (cards.length < 2 && state === null)) {
      continue;
    }
    const list = byName.get(name) ?? { name, state: state ?? "reading", works: [] };
    const known = new Set(list.works.map(({ key }) => key));
    const found = cards.flatMap((card) => {
      const work = known.has(card.key) ? null : toWork(card, chapters, base, site);
      if (!work) {
        return [];
      }
      known.add(card.key);
      return [{ element: card.element, title: work.title, work }];
    });
    const states = cardStates(found);
    list.works.push(...found.map(({ work }, at) => ({ ...work, state: states[at] ?? null })));
    byName.set(name, list);
  }
  return [...byName.values()].flatMap((list) => {
    const works = withoutLabels(list.works).filter(
      (w) => scannedListSchema.shape.works.element.safeParse(w).success,
    );
    return works.length > 0 ? [{ ...list, works: works.slice(0, 5_000) }] : [];
  });
}
