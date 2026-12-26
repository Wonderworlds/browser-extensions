import { expect, test } from "bun:test";
import { nextControl } from "./next";

const HERE = "https://lantern.test/manga/iron-mist/chapter-12";

/** Clicks the element marked `x`, or the first one. */
const click = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const target = doc.querySelector("[x]") ?? doc.body.firstElementChild;
  return target ? nextControl(target, HERE) : undefined;
};

const NEXT = "/manga/iron-mist/chapter-13";

test("next chapter for sure", () => {
  for (const html of [
    `<a rel="next" href="${NEXT}">13</a>`,
    `<a href="${NEXT}">Next</a>`,
    `<a href="${NEXT}">Suivant »</a>`,
    `<a href="${NEXT}" aria-label="Next chapter"><svg><path x></path></svg></a>`,
    `<a href="${NEXT}" class="btn next_page"><i x></i></a>`,
    `<a href="${NEXT}">→</a>`,
    "<button>Next Chapter</button>",
    "<button>Chapitre suivant</button>",
    '<button title="Épisode suivant"><b x>›</b></button>',
    '<button class="nextChapter"></button>',
    '<a href="#" class="next">Next chapter</a>',
  ]) {
    expect([html, click(html)]).toEqual([html, "sure"]);
  }
});

test("to be confirmed by the address", () => {
  for (const html of [
    "<button>Next</button>",
    "<button>›</button>",
    '<div class="reader-next" x></div>',
    '<a href="javascript:void(0)">Suivant</a>',
  ]) {
    expect([html, click(html)]).toEqual([html, "maybe"]);
  }
});

test("not the next chapter", () => {
  for (const html of [
    '<a href="/manga/iron-mist/chapter-11">Previous</a>',
    '<a href="/manga/iron-mist/chapter-11">« Next to last</a>',
    '<button class="next">Précédent</button>',
    "<button>Next page</button>",
    '<button aria-label="Image suivante">›</button>',
    `<a href="/manga/iron-mist/chapter-12?page=2" class="next">Next</a>`,
    '<div class="swiper"><button class="swiper-button-next"></button></div>',
    '<div class="swiper"><button x>Next</button></div>',
    `<li><a x href="${NEXT}">Chapter 13</a></li>`,
    `<li><a x href="${NEXT}">Chapter 13: Next stop</a></li>`,
    `<select x><option value="${NEXT}">Next chapter</option></select>`,
    '<a href="/manga/red-sand/chapter-13">Next Door</a>',
    '<a href="/manga/iron-mist">Next chapter</a>',
    "<button disabled>Next chapter</button>",
    '<a class="next disabled" href="#">Next chapter</a>',
    "<p x>What is next?</p>",
  ]) {
    expect([html, click(html)]).toEqual([html, null]);
  }
});
