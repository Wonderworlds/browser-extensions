import type { WorkState } from "../model";
import { fold } from "../text";
import { AUTHOR_LABEL, cleanAuthors } from "./authors";
import { textOf } from "./dom";
import { labelledItems } from "./labels";

/** What the card (or the row) of a work says in the list of a reader: authors and own status. */

const AUTHOR_WORD = "(?:authors?|auteurs?|artists?|artistes?|writers?)";
const AUTHOR_LINK = new RegExp(`/${AUTHOR_WORD}[/=?]|[?&]${AUTHOR_WORD}=`, "i");
/** "author", "book-author", "bookAuthor", but not "authorized". */
const AUTHOR_CLASS = /(?:^|[-_\s])(?:authors?|auteurs?)(?:$|[-_\s])|[a-z]Authors?(?:$|[-_\s])/;
const NOT_THE_WORK = "[class*=comment], [class*=review], [class*=avatar]";
const BY = /^(?:by|par)[\s:]+(?=\S)/i;

/** "Voss, Mara" is one person written the other way round, "Mara Voss, Tomo Ishida" are two. */
function namesIn(text: string, onePerson: boolean): string[] {
  const names = text
    .replace(/\([^)]*\)/g, " ")
    .replace(BY, "")
    .split(/[,，、]/)
    .map((name) => name.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const [last, first] = names;
  const reversed = onePerson || (!last?.includes(" ") && last !== last?.toUpperCase());
  return last && first && names.length === 2 && reversed ? [`${first} ${last}`] : names;
}

/** Text of an element, without the name of the field that it can hold. */
function nameText(element: Element): string {
  const text = textOf(element, 300);
  const label = AUTHOR_LABEL.exec(fold(text))?.[0];
  return label ? text.slice(label.length).replace(/^[\s:：]+/, "") : text;
}

/** Text of the header above each cell of a row; empty out of a table. */
function headersOf(row: Element): { cell: Element; header: string }[] {
  const cells = [...row.children].filter((e) => /^T[DH]$/.test(e.tagName));
  const heads = [...(row.closest("table")?.querySelectorAll("thead tr:last-child > *") ?? [])];
  return cells.length > 0 && cells.length === heads.length
    ? cells.map((cell, at) => ({ cell, header: fold(textOf(heads[at], 100)) }))
    : [];
}

const isAuthorHeader = (header: string) => {
  const label = AUTHOR_LABEL.exec(header)?.[0];
  return label !== undefined && label.length === header.length;
};

/** The surest place that names someone wins: they often repeat each other. */
export function cardAuthors(card: Element, title: string): string[] {
  const all = [...card.querySelectorAll("*")].filter((e) => !e.closest(NOT_THE_WORK));
  const texts = (elements: readonly Element[], onePerson: boolean) =>
    elements.flatMap((element) => namesIn(nameText(element), onePerson));
  const leaves = all.filter((element) => element.childElementCount === 0);
  const places: (() => string[])[] = [
    () =>
      texts(
        all.filter(
          (e) => e.tagName === "A" && AUTHOR_LINK.test(e.getAttribute("href")?.slice(0, 500) ?? ""),
        ),
        true,
      ),
    () => texts([...card.querySelectorAll("[itemprop=author], [rel=author]")], true),
    () => {
      const named = all.filter((e) => AUTHOR_CLASS.test(e.getAttribute("class") ?? ""));
      // The tightest elements: a bigger one also holds the label.
      return texts(
        named.filter((e) => !named.some((other) => other !== e && e.contains(other))),
        false,
      );
    },
    () =>
      texts(
        headersOf(card)
          .filter(({ header }) => isAuthorHeader(header))
          .map(({ cell }) => cell),
        false,
      ),
    () => labelledItems(card, AUTHOR_LABEL, cleanAuthors),
    () =>
      texts(
        leaves.filter((e) => BY.test(textOf(e, 100))),
        false,
      ),
  ];
  for (const read of places) {
    const authors = cleanAuthors(read()).filter((name) => fold(name) !== fold(title));
    if (authors.length > 0) {
      return authors;
    }
  }
  return [];
}

/** Words that only a reader says of a work. */
const READER_WORDS: readonly [WorkState, RegExp][] = [
  ["reading", /^(?:(?:currently )?reading|re ?reading|(?:en cours de )?lecture(?: en cours)?)$/],
  [
    "todo",
    /^(?:plan(?:ned|ning)? to read|(?:want )?to read|read later|(?:envie d[e'’] ?|a )lire(?: plus tard)?|pile a lire|pal)$/,
  ],
  ["done", /^(?:already read|finished reading|(?:deja )?lue?s?)$/],
  ["paused", /^(?:did not finish|dnf|lecture en pause)$/],
];
/** Words that a site also uses for the publication of the work, or on a button. */
const SHARED_WORDS: readonly [WorkState, RegExp][] = [
  ["reading", /^en cours$/],
  ["todo", /^(?:planned|a commencer|wish ?list)$/],
  ["done", /^(?:read|completed?|finished|termine(?:e|s|es)?|fini(?:e|s|es)?)$/],
  [
    "paused",
    /^(?:on hold|paused?|dropped|stopped|en pause|en attente|abandonne(?:e|s|es)?|arrete(?:e|s|es)?)$/,
  ],
];
const PUBLICATION =
  /^(?:on ?going|releasing|publishing|publication|airing|(?:on )?hiatus|cancell?ed|discontinued|season end|en cours de (?:publication|parution)|en parution|annulee?)$/;
/** Names of a column, a label or a class that is about the reader. */
const READER_PLACE =
  /shel(?:f|ves)|etagere|(?:reading|my|user|list|read)[-_ ]?status|(?:mon|ma) (?:statut|liste)|statut de lecture/;

const wordsOf = (text: string) =>
  fold(text)
    .replace(/[-_\s]+/g, " ")
    .replace(/ ?[:：]$/, "")
    .trim();
const find = (words: typeof READER_WORDS, text: string): WorkState | null =>
  words.find(([, pattern]) => pattern.test(text))?.[0] ?? null;

const ACTIVE = "[aria-pressed=true], [aria-selected=true], [aria-checked=true], .active, .selected";

interface Badge {
  /** Where it is in the card: the same place says the same thing of all the works. */
  place: string;
  text: string;
  /** Its class, its column or its label tells that it is about the reader. */
  reader: boolean;
  active: boolean;
}

function placeOf(element: Element, card: Element, header: { cell: Element; at: number } | null) {
  let depth = 0;
  const names: string[] = [];
  for (let e: Element | null = element; e && e !== card; e = e.parentElement) {
    depth += 1;
    names.push(e.getAttribute("class") ?? "");
  }
  return { place: `${header?.at ?? ""} ${element.tagName} ${depth}`, names: names.join(" ") };
}

/** Short texts of the card that are a status, of the reader or of the publication. */
function badgesOf(card: Element, title: string): Badge[] {
  const headers = headersOf(card).map((item, at) => ({ ...item, at }));
  return [...card.querySelectorAll("*")].flatMap((element) => {
    const text = wordsOf(textOf(element, 60));
    const known = find(READER_WORDS, text) ?? find(SHARED_WORDS, text);
    if (
      element.childElementCount > 0 ||
      element.closest("select, script, style") ||
      (known === null && !PUBLICATION.test(text)) ||
      text === wordsOf(title)
    ) {
      return [];
    }
    const header = headers.find(({ cell }) => cell.contains(element)) ?? null;
    const { place, names } = placeOf(element, card, header);
    const label = textOf(element.previousElementSibling, 60);
    const reader = [names, header?.header ?? "", label].some((name) =>
      READER_PLACE.test(fold(name)),
    );
    return [{ place, text, reader, active: element.closest(ACTIVE) !== null }];
  });
}

/** The choice shown by a list of statuses, such as "Reading, Completed, Dropped". */
function selectedState(card: Element): WorkState | null {
  const stateOf = (option: Element | undefined) => {
    const text = wordsOf(textOf(option, 60));
    return find(READER_WORDS, text) ?? find(SHARED_WORDS, text);
  };
  for (const select of card.querySelectorAll("select")) {
    if ([...select.options].filter((option) => stateOf(option) !== null).length >= 2) {
      return stateOf(select.selectedOptions[0]);
    }
  }
  return null;
}

/**
 * Status that the reader gave to each work of a list, null when its card does not say. "Completed"
 * is often about the publication: it only counts in a place that is about the reader, which the
 * other works of the list can tell ("Plan to read" at the same place).
 */
export function cardStates(
  cards: readonly { element: Element; title: string }[],
): (WorkState | null)[] {
  const badges = cards.map(({ element, title }) => badgesOf(element, title));
  const all = badges.flat();
  const publication = new Set(all.filter((b) => PUBLICATION.test(b.text)).map((b) => b.place));
  const reader = new Set(
    all
      .filter((badge) => badge.reader || find(READER_WORDS, badge.text) !== null)
      .map((badge) => badge.place)
      .filter((place) => !publication.has(place)),
  );
  return cards.map(({ element }, at) => {
    const own = (badges[at] ?? []).filter((badge) => reader.has(badge.place));
    const active = own.filter((badge) => badge.active);
    const states = new Set(
      (active.length > 0 ? active : own).map(
        ({ text }) => find(READER_WORDS, text) ?? find(SHARED_WORDS, text),
      ),
    );
    // Several ones are the choices of a menu, not the status.
    const [state] = states.size === 1 ? states : [];
    return selectedState(element) ?? state ?? null;
  });
}
