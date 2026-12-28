/**
 * End-to-end journeys in real, headless browsers, on the fake sites of scripts/fixture-site.ts.
 *
 *   bun run e2e            # builds, then Chrome, Firefox and the Opera build
 *   bun e2e/run.ts chrome  # one browser, on an existing build
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { startFixtures } from "../scripts/fixture-site";
import { launchChrome } from "./chrome";
import { byText, type Driver, type FrameName, until } from "./driver";
import { launchFirefox } from "./firefox";

const ROOT = join(import.meta.dir, "..");
const SHOTS = process.env["SHOTS"] ?? join(ROOT, ".output/e2e/shots");

interface StoredWork {
  id: string;
  title: string;
  state: string;
  readThrough: number;
  reread: { chapter: number } | null;
  extra: number[];
  total: number | null;
  tags: string[];
  authors: string[] | null;
  note: string;
  rating: number | null;
  favorite: boolean;
  typeId: string | null;
  familyId: string | null;
  sources: { siteId: string; key: string }[];
  saga: { id: string; volume: number | null } | null;
  position: { chapter: number; page: number } | null;
}
interface StoredLibrary {
  works: Record<string, StoredWork>;
  tags: { value: string; label: string }[];
  sites: { origins: string[]; typeId: string | null }[];
  ignored: unknown[];
  sagas: { title: string }[];
}

/** The host of the frames is what the mouse would touch where the toast is. */
const TOAST_VISIBLE = `[0, 360, 372].some((panel) => {
  const e = document.elementFromPoint(innerWidth - 12 - panel - 300, innerHeight - 24);
  return e !== null && e !== document.body && e.parentElement === document.documentElement;
})`;

function tools(driver: Driver, sites: ReturnType<typeof startFixtures>) {
  const text = async (name: FrameName) =>
    ((await driver.frame<string>(name, "document.body.innerText")) ?? "").replace(/\s+/g, " ");
  const sees = (name: FrameName, wanted: string, timeout?: number) =>
    until(
      `${name} shows "${wanted}"`,
      async () => {
        const shown = await text(name);
        if (!shown.includes(wanted)) {
          throw new Error(`shows: ${shown}`);
        }
        if (name === "toast" && !(await driver.page<boolean>(TOAST_VISIBLE))) {
          throw new Error("the toast is there, but not visible");
        }
        return true;
      },
      timeout,
    );
  const press = (name: FrameName | "page", label: string, options?: { ctrl?: boolean }) =>
    until(`${name}: click "${label}"`, () => driver.clickIn(name, byText(label), options));
  /** The library as stored, read from a page of the extension opened in this tab. */
  const stored = async (): Promise<StoredLibrary> => {
    const back = await driver.url();
    await driver.openOptions("#settings");
    const all = await driver.page<{ library?: StoredLibrary }>(
      "(globalThis.browser ?? chrome).storage.local.get('library')",
    );
    await driver.goto(back);
    return all.library ?? { works: {}, tags: [], sites: [], ignored: [], sagas: [] };
  };
  const work = async (title: string) => {
    const found = Object.values((await stored()).works).find((item) => item.title === title);
    if (!found) {
      throw new Error(`"${title}" is not in the library`);
    }
    return found;
  };
  const toEnd = () =>
    driver.page(
      "(() => { const r = document.querySelector('#reader'); if (r) { r.scrollTop = 6 * 900 - r.clientHeight + 40; } else { const t = document.querySelector('.texte'); scrollTo(0, t.offsetTop + t.offsetHeight - innerHeight + 40); } return true; })()",
    );
  /** The panel stays open from one page to the next: the icon would close it. */
  const openPanel = async () => {
    await Bun.sleep(1_200);
    if (!(await text("panel"))) {
      await driver.icon();
      await until("panel", () => text("panel"));
    }
  };
  /** Types a value in a field of React, and leaves the field. */
  const fill = (name: FrameName, selector: string, value: string) =>
    until(`fill ${selector}`, () =>
      driver.frame<boolean>(
        name,
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
      ),
    );
  const shot = (name: string) => driver.shot(join(SHOTS, `${driver.name}-${name}.png`));
  return { driver, sites, text, sees, press, stored, work, toEnd, openPanel, fill, shot };
}
type Tools = ReturnType<typeof tools>;

const equal = (what: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

const JOURNEY: [name: string, run: (t: Tools) => Promise<void>][] = [
  [
    "the icon offers to follow a site, then the work",
    async ({ driver, sites, sees, press, work, shot }) => {
      await driver.goto(sites.scanUrl("iron-mist", 8));
      await driver.icon();
      await sees("toast", "à vos sites ?");
      await shot("01-ask-site");
      await press("toast", "Ajouter");
      await driver.allow();
      await sees("toast", "Vous êtes au chapitre 8");
      await sees("toast", "Tags du site"); // Read on the page of the work.
      await press("toast", "Steampunk");
      await shot("02-new-work");
      await press("toast", "Suivre");
      await sees("toast", "Ajoutée à votre liste");
      const { tags, authors } = await work("Iron Mist");
      equal("tags", tags, ["steampunk"]);
      equal("authors", authors, ["Mara Voss", "Tomo Ishida"]);
    },
  ],
  [
    "the end of a chapter marks it read, without asking",
    async ({ toEnd, work }) => {
      const before = await work("Iron Mist");
      equal("read before", [before.readThrough, before.total, before.state], [7, 12, "reading"]);
      await Bun.sleep(1_500);
      await toEnd();
      // Reading the library leaves the page: not before the chapter is counted.
      await Bun.sleep(2_500);
      equal("read after", (await work("Iron Mist")).readThrough, 8);
    },
  ],
  [
    "the site's next button marks the chapter read",
    async ({ driver, sites, work }) => {
      await driver.goto(sites.scanUrl("iron-mist", 9));
      await Bun.sleep(1_500);
      await driver.clickIn("page", "document.querySelector('#next')");
      await Bun.sleep(1_500);
      equal("address", new URL(await driver.url()).pathname.endsWith("-chapter-10"), true);
      equal("read", (await work("Iron Mist")).readThrough, 9);
    },
  ],
  [
    "the position is saved and the panel resumes it, then goes back",
    async ({ driver, sites, press, sees, text, openPanel, shot }) => {
      await driver.goto(sites.scanUrl("iron-mist", 10));
      await Bun.sleep(1_500);
      await driver.page("(document.querySelector('#reader').scrollTop = 2750, true)");
      await Bun.sleep(3_500);
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await until("no work being read", async () => !(await text("panel")).includes("Vous lisez"));
      await sees("panel", "Iron Mist");
      await shot("03-panel");
      await press("panel", "Reprendre");
      await until("chapter opened", async () => (await driver.url()).endsWith("-chapter-10"));
      await sees("toast", "Reprise à la page");
      const top = await until("scrolled", () =>
        driver.page<number>("document.querySelector('#reader')?.scrollTop"),
      );
      if (top < 1_700 || top > 3_700) {
        throw new Error(`resumed at ${top}px instead of about 2700`);
      }
      await shot("04-resumed");
      await press("panel", "Rester ici");
      await until("way back hidden", async () => !(await text("panel")).includes("Revenir à"));

      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await press("panel", "Reprendre");
      await until("opened again", async () => (await driver.url()).endsWith("-chapter-10"));
      await press("panel", "Revenir à");
      await until("back", async () => (await driver.url()).includes("/news/"));
    },
  ],
  [
    "ctrl+click opens another tab",
    async ({ driver, sees, press }) => {
      await sees("panel", "Iron Mist");
      const before = await driver.tabCount();
      await press("panel", "Reprendre", { ctrl: true });
      await until("new tab", async () => (await driver.tabCount()) === before + 1);
      equal("this tab", (await driver.url()).includes("/news/"), true);
      await driver.closeOthers();
    },
  ],
  [
    "a jump asks, and marks the chapters in between",
    async ({ driver, sites, sees, press, work }) => {
      await driver.goto(sites.scanUrl("iron-mist", 12));
      await sees("toast", "Vous sautez des chapitres");
      await press("toast", "Marquer 10 à 11 comme lus");
      await Bun.sleep(800);
      equal("read", (await work("Iron Mist")).readThrough, 11);
    },
  ],
  [
    "an old chapter is read again, and the furthest one is kept",
    async ({ driver, sites, sees, press, toEnd, openPanel, work, shot }) => {
      const bookmark = async () => {
        const { readThrough, reread } = await work("Iron Mist");
        return [readThrough, reread?.chapter ?? null];
      };
      await driver.goto(sites.scanUrl("iron-mist", 3));
      await sees("toast", "Chapitre déjà lu");
      await shot("14-already-read");
      await press("toast", "Relire à partir du 3");
      await Bun.sleep(1_000);
      await toEnd();
      await Bun.sleep(2_500);
      equal("read again", await bookmark(), [11, 3]);
      await driver.goto(sites.scanUrl("iron-mist", 7));
      await sees("toast", "Revenir au 4");
      await press("toast", "Revenir au 4");
      await until("back to 4", async () => (await driver.url()).endsWith("-chapter-4"));

      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await sees("panel", "Relecture");
      await shot("15-rereading-list");
      await press("panel", "Voir la fiche de Iron Mist");
      await sees("panel", "Max lu");
      await shot("16-rereading-sheet");
      await press("panel", "Arrêter la relecture");
      await Bun.sleep(800);
      equal("stopped", await bookmark(), [11, null]);
    },
  ],
  [
    "the same work on another site is recognised by its other title",
    async ({ driver, sites, sees, press, work, stored, shot }) => {
      await driver.goto(`${sites.novel}/roman/brume-de-fer/chapitre-12`);
      await driver.icon();
      await sees("toast", "à vos sites ?");
      await press("toast", "Novel");
      await shot("05-site-type");
      await press("toast", "Ajouter");
      await driver.allow();
      await sees("toast", "Vous suivez déjà « Iron Mist »");
      await shot("05-same-work");
      await press("toast", "Ajouter ce site");
      await sees("toast", "Page associée à Iron Mist");
      equal("sites", (await work("Iron Mist")).sources.length, 2);
      const novels = (await stored()).sites.find((site) => site.origins.includes(sites.novel));
      equal("type of the site", novels?.typeId, "novel");
    },
  ],
  [
    "the last chapter of a complete work finishes it",
    async ({ driver, sites, toEnd, sees }) => {
      await driver.goto(sites.scanUrl("iron-mist", 12));
      await Bun.sleep(1_500);
      await toEnd();
      await sees("toast", "Œuvre terminée", 12_000);
      // The library is read in the next journey: this leaves the page, and its message.
    },
  ],
  [
    "a finished work is rated and commented, and becomes a favorite",
    async ({ driver, sites, sees, press, fill, work, openPanel, text, shot }) => {
      // The offer stays on the next page.
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await sees("toast", "Pas de note");
      await fill("toast", "input[type=range]", "4.5");
      await sees("toast", "4,5 sur 5");
      await fill("toast", "textarea", "Belle fin");
      await shot("17-rate");
      await press("toast", "Enregistrer");
      await sees("toast", "Note enregistrée");
      await press("toast", "Fermer");
      await openPanel();
      await press("panel", "Filtres");
      await press("panel", "Favoris seulement");
      await sees("panel", "Aucune œuvre ici.");
      await press("panel", "Favoris seulement");
      await press("panel", "État");
      await press("panel", "Terminée");
      await press("panel", "Voir la fiche de Iron Mist");
      await sees("panel", "4,5 sur 5");
      await press("panel", "Ajouter aux favoris");
      await until("heart", () =>
        driver.frame<boolean>("panel", `Boolean(${byText("Retirer des favoris")})`),
      );
      await shot("18-sheet-rated");
      await press("panel", "Retour");
      await press("panel", "Filtres");
      await press("panel", "Effacer les filtres");
      await press("panel", "Favoris seulement");
      await sees("panel", "Iron Mist");
      equal("list", (await text("panel")).includes("Iron Mist"), true);
      await shot("19-favorites");
      await press("panel", "Effacer les filtres");
      const { state, readThrough, rating, note, favorite } = await work("Iron Mist");
      equal("state", [state, readThrough], ["done", 12]);
      equal("opinion", [rating, note, favorite], [4.5, "Belle fin", true]);

      // In the table, with the mouse: to the left, then back.
      await driver.openOptions("#library");
      const slider = `document.querySelector('[aria-label="Ma note pour Iron Mist"]')?.parentElement`;
      const says = (wanted: string) =>
        until(wanted, () =>
          driver.page<boolean>(
            `${slider}?.firstElementChild.getAttribute("aria-valuetext") === ${JSON.stringify(wanted)}`,
          ),
        );
      await says("4,5 sur 5");
      await driver.drag(slider, 0.88, 0.48);
      await says("2,5 sur 5");
      await shot("29-rate-table");
      equal("dragged", (await work("Iron Mist")).rating, 2.5);
      await driver.openOptions("#library");
      await says("2,5 sur 5");
      await driver.drag(slider, 0.48, 0.88);
      await says("4,5 sur 5");
      equal("dragged back", (await work("Iron Mist")).rating, 4.5);
    },
  ],
  [
    "an ignored work is never offered again",
    async ({ driver, sites, sees, press, text, openPanel }) => {
      await driver.goto(sites.scanUrl("kitsune-404", 3));
      await openPanel();
      await sees("panel", "Kitsune 404");
      await press("panel", "Suivre");
      await sees("toast", "Kitsune 404");
      // The frame grows when they arrive: the driver, unlike a mouse, aims inside the frame.
      await sees("toast", "Tags du site");
      await press("toast", "Ignorer");
      await sees("toast", "ne sera plus proposée");
      await driver.goto(sites.scanUrl("kitsune-404", 4));
      await Bun.sleep(1_000);
      await driver.goto(sites.scanUrl("kitsune-404", 5));
      await Bun.sleep(2_000);
      equal("toast", (await text("toast")).includes("Suivre cette"), false);
    },
  ],
  [
    "a list of the site is imported",
    async ({ driver, sites, sees, press, stored, openPanel, shot }) => {
      await driver.goto(`${sites.scan}/user?tab=followed`);
      await openPanel();
      await press("panel", "Ajouter ou importer");
      await until("import tab", () =>
        driver.clickIn("panel", byText("Importer une liste", "button, [role=tab]")),
      );
      await press("panel", "Analyser la page");
      await sees("panel", "2 œuvres trouvées");
      await shot("06-import");
      await press("panel", "Vérifier les 2 œuvres");
      await press("panel", "Récupérer les tags");
      await sees("panel", "Œuvres avec des tags : 1 sur 1"); // The other one has tags already.
      await until("tag", () =>
        driver.clickIn(
          "panel",
          "[...document.querySelectorAll('button')].find((e) => e.textContent.startsWith('Mystery'))",
        ),
      );
      await shot("06-import-tags");
      await press("panel", "Importer 2 œuvres");
      await sees("panel", "Import terminé");
      const { works, tags } = await stored();
      equal("tags", tags.map(({ label }) => label).toSorted(), ["Mystery", "Steampunk"]);
      const titles = Object.values(works).map((item) => `${item.title} ${item.readThrough}`);
      equal("works", titles.toSorted(), ["Iron Mist 12", "The Lantern Keeper’s Son 12"]);
    },
  ],
  [
    "the authors missing after an import are read when a chapter is opened",
    async ({ driver, sites, work }) => {
      const authors = async () => (await work("The Lantern Keeper’s Son")).authors;
      equal("imported", await authors(), null);
      await driver.goto(sites.scanUrl("the-lantern-keepers-son", 13));
      await Bun.sleep(2_500); // Reading the library leaves the page.
      equal("read", await authors(), ["Élise Marchand"]);
    },
  ],
  [
    "a removed chapter offers the other site",
    async ({ driver, sites, sees }) => {
      sites.remove(sites.scanUrl("iron-mist", 11));
      await driver.goto(sites.scanUrl("iron-mist", 11));
      await sees("toast", "n’est plus sur");
    },
  ],
  [
    "the site at a new address is recognised",
    async ({ driver, sites, sees, press, stored }) => {
      await driver.goto(sites.moved + sites.scanPath("the-lantern-keepers-son", 13));
      await driver.icon();
      await sees("toast", "à une nouvelle adresse ?");
      await press("toast", "Relier");
      await driver.allow();
      await Bun.sleep(1_500);
      const { sites: known } = await stored();
      equal("sites", [known.length, known.some((site) => site.origins.length === 2)], [2, true]);
    },
  ],
  [
    "the library page lists, filters and tags the works",
    async ({ driver, stored, shot, work }) => {
      await driver.openOptions("#library");
      const body = () => driver.page<string>("document.body.innerText");
      await until("table", async () => (await body()).includes("The Lantern Keeper’s Son"));
      equal("authors in the table", (await body()).includes("Élise Marchand"), true);
      await shot("07-library");

      // The menus of the headers, then a row edited in place. With the mouse.
      const pressIn = (label: string, selector?: string) =>
        until(`click ${label}`, () => driver.clickIn("page", byText(label, selector)));
      const title = "The Lantern Keeper’s Son";
      const rows = () => driver.page<number>("document.querySelectorAll('tbody tr').length");
      const total = await rows();
      await pressIn("État");
      await pressIn("Terminée", "[role=dialog] label");
      await until("filtered", async () => (await rows()) < total);
      await shot("30-head-menu");
      // This click only closes the menu.
      await driver.drag("document.querySelector('tbody tr td:nth-child(8)')", 0.5, 0.5);
      await until("menu closed", () => driver.page("!document.querySelector('[role=dialog]')"));
      equal("no row expanded", await driver.page("!document.querySelector('tbody section')"), true);
      await pressIn("Effacer les filtres");
      await until("all", async () => (await rows()) === total);
      await pressIn("Tags", "th button");
      const tagged = await rows();
      await pressIn("Steampunk", "[role=dialog] button");
      await until("tag included", async () => !(await body()).includes(title));
      await pressIn("Steampunkinclus", "[role=dialog] button");
      await until("tag excluded", async () => (await body()).includes(title));
      equal("hidden", (await rows()) < tagged, true);
      await shot("32-excluded-tag");
      await pressIn("Steampunkexclu", "[role=dialog] button");
      await until("tag forgotten", async () => (await rows()) === tagged);
      await pressIn("Gérer les tags", "[role=dialog] button");
      await Bun.sleep(500); // The menu leaves: it must not take the focus back.
      const inPane = (selector: string) =>
        driver.page<number>(`document.querySelectorAll("aside ${selector}").length`);
      const focus = "Boolean(document.activeElement?.closest('aside'))";
      equal("focus in the pane", await driver.page(focus), true);
      const kept = JSON.stringify((await stored()).works);
      await driver.page(
        `(() => { const e = document.activeElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "steam"); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
      );
      await until("tag found", async () => (await inPane("[aria-pressed]")) === 1);
      await until("tag marked", () =>
        driver.clickIn("page", "document.querySelector('aside [aria-pressed]')"),
      );
      await until("delete offered", async () => (await inPane("footer button")) === 2);
      await shot("33-manage-tags");
      await pressIn("Supprimer le tag");
      await until("tag deleted", async () =>
        (await stored()).tags.every((tag) => tag.label !== "Steampunk"),
      );
      equal(
        "no work keeps it",
        JSON.stringify((await stored()).works).includes("steampunk"),
        false,
      );
      await Bun.sleep(600); // The message slides in: a click would miss its button.
      await pressIn("Annuler");
      await until("tag back", async () => JSON.stringify((await stored()).works) === kept);
      await pressIn("Fermer les tags");
      equal(
        "nothing to scroll sideways",
        await driver.page(
          "[...document.querySelectorAll('main, main *')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1).length",
        ),
        0,
      );

      const open = `[...document.querySelectorAll("tbody tr")].find((e) => e.textContent.includes(${JSON.stringify(title)}))?.children[2]`;
      await until("row", () => driver.clickIn("page", open));
      await until("expanded", () =>
        driver.page("Boolean(document.querySelector('tbody section'))"),
      );
      const links = await driver.page<string[]>(
        "[...document.querySelectorAll('tbody section li a')].map((a) => a.href)",
      );
      equal("links", links.length > 0 && links.every((url) => url.startsWith("http")), true);
      await shot("31-expanded");
      const field = (name: string) =>
        `[...document.querySelectorAll("tbody section label")].find((e) => e.textContent === ${JSON.stringify(name)})?.control`;
      const typeIn = (name: string, value: string) =>
        driver.page(
          `(() => { const e = ${field(name)}; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
        );
      await typeIn("Titre", "Lantern");
      await pressIn("Auteurs", "label"); // Leaves the field.
      await until("saved", async () => (await body()).includes("Modification enregistrée"));
      equal("title", Boolean(await work("Lantern")), true);
      await driver.openOptions("#library");
      await pressIn("Déplier Lantern");
      await typeIn("Titre", title);
      await pressIn("Auteurs", "label");
      await until("saved", async () => (await body()).includes("Modification enregistrée"));
      equal("title back", Boolean(await work(title)), true);
      await driver.openOptions("#settings");
      await until("settings", async () => (await body()).includes("Exporter"));
      await shot("08-settings");
      equal("ignored", (await stored()).ignored.length, 1);
    },
  ],
  [
    "each type has its tab, a site gives one to its works",
    async ({ driver, sites, sees, press, stored, openPanel, shot }) => {
      const body = () => driver.page<string>("document.body.innerText");
      const shows = (wanted: string) =>
        until(`page shows "${wanted}"`, async () => (await body()).includes(wanted));
      const pressIn = (label: string, selector?: string) =>
        until(`page: click "${label}"`, () => driver.clickIn("page", byText(label, selector)));
      const nameType = async (name: string) => {
        await until("name of the type", () =>
          driver.page<boolean>(
            `(() => { const e = document.querySelector("[role=dialog] input"); if (!e) return false; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, ${JSON.stringify(name)}); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
          ),
        );
        await pressIn("Ajouter", "[role=dialog] button");
      };
      const typesOf = async () => Object.values((await stored()).works).map((item) => item.typeId);
      equal(
        "no type yet",
        (await typesOf()).every((type) => type === null),
        true,
      );

      await driver.openOptions("#settings");
      await pressIn("Détails de");
      await pressIn("Type par défaut de", "[role=combobox]");
      await pressIn("Webtoon", "[role=option]");
      const closed = () =>
        until("the list is closed", async () => {
          const open = "Boolean(document.querySelector('[role=listbox], [role=menu]'))";
          return !(await driver.page<boolean>(open));
        });
      await closed();
      await pressIn("Classer en Webtoon");
      await shows("classée");
      await shot("32-types-settings");
      equal("given", (await typesOf()).includes("webtoon"), true);

      await driver.openOptions("#library");
      await shot("33-types-tabs");
      await pressIn("Webtoon", "nav a");
      // Not the address: it changes just before the tab, which empties the selection.
      await until("tab", () =>
        driver.page<boolean>(
          "document.querySelector('nav a[aria-current=page]')?.textContent.startsWith('Webtoon')",
        ),
      );
      await pressIn("Sélectionner Iron Mist", "[role=checkbox]");
      await shows("1 œuvre sélectionnée");
      await pressIn("Changer de type");
      await pressIn("Manga", "[role=menuitem]");
      await shows("1 œuvre classée : Manga");
      await pressIn("Manga 1", "nav a");
      await shows("Iron Mist");
      for (const name of ["BD", "Comics", "Manhua"]) {
        if (name === "Manhua") {
          await shot("34-five-types");
        }
        await pressIn("Ajouter un type");
        await nameType(name);
        await shows("Aucune œuvre dans cet onglet.");
      }
      await pressIn("Choisir un type, Manhua");
      await Bun.sleep(300);
      await shot("35-types-menu");
      await pressIn("Manga", "[role=menuitem]");
      await shows("Iron Mist");

      // The type of the site is offered with a new work.
      await driver.goto(`${sites.novel}/roman/le-mascaret/chapitre-2`);
      await openPanel();
      await press("panel", "Suivre");
      await sees("toast", "par défaut sur ce site");
      await shot("36-type-toast");
      await press("toast", "Webtoon");
      await sees("toast", "pour cette œuvre seulement");
    },
  ],
  [
    "a title known in another type is followed as another version",
    async ({ driver, sites, sees, press, openPanel, stored, shot }) => {
      const body = () => driver.page<string>("document.body.innerText");
      const shows = (wanted: string) =>
        until(`page shows "${wanted}"`, async () => (await body()).includes(wanted));
      const pressIn = (label: string, selector?: string) =>
        until(`page: click "${label}"`, () => driver.clickIn("page", byText(label, selector)));
      const versions = async () =>
        Object.values((await stored()).works).filter(
          (item) => item.title === "The Lantern Keeper’s Son",
        );
      const familyIds = async () => new Set((await versions()).map((item) => item.familyId));
      const before = await versions();
      equal("one version", before.length, 1);

      await driver.goto(`${sites.novel}/roman/the-lantern-keepers-son/chapitre-3`);
      await openPanel();
      await press("panel", "Suivre");
      await sees("toast", "En Novel, avec sa propre progression");
      await shot("37-version-toast");
      await press("toast", "Suivre");
      await sees("toast", "The Lantern Keeper’s Son suivie en Novel");
      await shot("38-version-added");
      const after = await versions();
      equal("two versions", after.length, 2);
      // The type of the open site is chosen in the panel.
      await press("panel", "Filtres");
      await until("type of the site", () =>
        driver.clickIn("panel", byText("Novel 1", "[role=group] button[aria-pressed=true]")),
      );
      await shot("38-panel-type");
      equal("linked", (await familyIds()).size === 1 && !(await familyIds()).has(null), true);
      equal(
        "the first one keeps its progress",
        after.find((item) => item.id === before[0]?.id)?.readThrough,
        before[0]?.readThrough,
      );

      await driver.openOptions("#library/novel");
      await pressIn("Déplier The Lantern Keeper’s Son");
      await shows("Même œuvre, autres types");
      await shot("39-versions-row");
      await pressIn("Voir la version The Lantern Keeper’s Son");
      await until("the other tab", () =>
        driver.page<boolean>(
          "location.hash !== '#library/novel' && Boolean(document.querySelector('section[aria-label^=Fiche]'))",
        ),
      );
      await pressIn("Dissocier la version The Lantern Keeper’s Son");
      await until("unlinked", async () => (await familyIds()).has(null));

      // The next journeys expect a single work with this title.
      await driver.openOptions("#library/novel");
      await pressIn("Déplier The Lantern Keeper’s Son");
      await pressIn("Retirer de la bibliothèque");
      await until("removed", async () => (await versions()).length === 1);
    },
  ],
  [
    "the sheet of a work keeps a note and tags",
    async ({ driver, sites, sees, press, openPanel, fill, work, shot }) => {
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await press("panel", "Voir la fiche de The Lantern Keeper’s Son");
      await sees("panel", "Élise Marchand");
      await press("panel", "Commentaire");
      await fill("panel", "textarea", "Relire le chapitre 3");
      await press("panel", "Infos");
      await press("panel", "Choisir des tags");
      for (const tag of ["Été à lire", "Seinen", "Voyage"]) {
        await fill("panel", "[aria-label='Chercher ou créer un tag']", tag);
        await press("panel", `Créer « ${tag} »`);
        await until(`tag ${tag}`, () => driver.clickIn("panel", byText(tag, "label")));
        // Unchecked above, checked again: the list stays open.
        await Bun.sleep(300);
        await press("panel", tag);
        await Bun.sleep(300);
      }
      await press("panel", "Seinen");
      await shot("09-sheet");
      await Bun.sleep(1_500);
      const { note, tags } = await work("The Lantern Keeper’s Son");
      equal(
        "note and tags",
        [note, tags],
        [
          "Relire le chapitre 3",
          ["mystery", "etealire", "voyage"], // The first one comes from the import.
        ],
      );
    },
  ],
  [
    "the panel is docked beside the page, then detached",
    async ({ driver, sites, press, openPanel, shot }) => {
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      const width = () => driver.page<number>("document.body.getBoundingClientRect().width");
      const before = await width();
      await press("panel", "Ancrer");
      await until("docked", async () =>
        driver.name === "chrome" ? driver.hasSidePanel() : (await width()) < before - 200,
      );
      await shot("10-docked");
      await driver.undock();
      await until(
        "detached",
        async () => !(await driver.hasSidePanel()) && (await width()) === before,
      );
    },
  ],
  [
    "docked, a new site is followed with the icon or with the panel",
    async ({ driver, sites, sees, press, text, stored, openPanel }) => {
      if (driver.name !== "chrome") {
        return; // The docked panel belongs to the page: the icon already works the same way.
      }
      const novel = `${sites.novel}/roman/brume-de-fer/chapitre-9`;
      const follows = async () =>
        (await stored()).sites.some((site) => site.origins.includes(sites.novel));
      const forget = async () => {
        await driver.openOptions("#settings");
        await driver.page(
          `(async () => { const { library } = await chrome.storage.local.get("library"); library.sites = library.sites.filter((site) => !site.origins.includes("${sites.novel}")); await chrome.storage.local.set({ library }); return true; })()`,
        );
        equal("forgotten", await follows(), false);
      };
      await forget();
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await press("panel", "Ancrer");
      await until("docked", () => driver.hasSidePanel());

      await driver.goto(novel);
      await Bun.sleep(1_000);
      await driver.icon();
      await sees("toast", "à vos sites ?");
      equal("panel kept", await driver.hasSidePanel(), true);
      await press("toast", "Pas maintenant");
      await until("closed toast", async () => !(await text("toast")));

      await until("panel button", () => driver.clickInSidePanel("Suivre ce site"));
      await Bun.sleep(1_500);
      equal("followed", await follows(), true);
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await driver.undock();
      await until("detached", async () => !(await driver.hasSidePanel()));
    },
  ],
  [
    "lists are apart: a work moves to another one, a new window keeps the default",
    async ({ driver, sites, sees, press, openPanel, stored, shot }) => {
      const pressIn = (label: string, selector?: string) =>
        until(`click ${label}`, () => driver.clickIn("page", byText(label, selector)));
      const shows = (wanted: string) =>
        until(`page shows "${wanted}"`, async () =>
          (await driver.page<string>("document.body.innerText")).includes(wanted),
        );
      const before = Object.keys((await stored()).works).length;
      await driver.openOptions("#settings");
      await pressIn("Nouvelle liste");
      await until("name", () =>
        driver.page<boolean>(
          `(() => { const e = document.querySelector("[role=dialog] input"); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "Soirée"); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
        ),
      );
      await pressIn("Créer");
      await shows("Sites suivis dans « Ma lecture »");
      await shot("20-lists");

      await driver.openOptions("#library");
      await pressIn("Sélectionner Iron Mist", "[role=checkbox]");
      await pressIn("Déplacer vers");
      await pressIn("Soirée", "[role=menuitem]");
      await shows("reste suivi dans « Ma lecture »");
      await shot("21-move");
      await pressIn("Déplacer", "[role=dialog] button");
      await shows("1 œuvre déplacée");
      equal("moved", Object.keys((await stored()).works).length, before - 1);

      await driver.goto(sites.scanUrl("iron-mist", 12));
      await openPanel();
      await press("panel", "Changer de liste, Ma lecture");
      await until("menu", () => driver.clickIn("panel", byText("Soirée", "[role=menuitemradio]")));
      await sees("panel", "Vous lisez");
      await sees("panel", "Iron Mist");
      await shot("22-other-list");

      // A real second window, on the same page: it knows nothing of the other list.
      await driver.openOptions("#library");
      await shows("Iron Mist");
      const url = JSON.stringify(sites.scanUrl("iron-mist", 12));
      const opened = await driver.page(
        `(async () => {
          const b = globalThis.browser ?? chrome;
          const w = await b.windows.create({ url: ${url} });
          let result = "never read";
          for (let i = 0; i < 60 && result === "never read"; i += 1) {
            await new Promise((r) => setTimeout(r, 100));
            const { tabs, windowLists } = await b.storage.local.get(["tabs", "windowLists"]);
            const [tab] = await b.tabs.query({ windowId: w.id });
            const state = tabs?.[tab?.id];
            if (state?.siteId) result = [state.workId, String(w.id) in windowLists.windows];
          }
          await b.windows.remove(w.id);
          return result;
        })()`,
      );
      equal("new window", opened, [null, false]);

      await pressIn("Sélectionner Iron Mist", "[role=checkbox]");
      await pressIn("Déplacer vers");
      await pressIn("Ma lecture", "[role=menuitem]");
      await pressIn("Déplacer", "[role=dialog] button");
      await shows("1 œuvre déplacée");
      await driver.openOptions("#settings");
      await pressIn("Supprimer « Soirée »");
      await pressIn("Supprimer", "[role=dialog] button");
      await shows("Liste « Soirée » supprimée");
      equal("back", Object.keys((await stored()).works).length, before);
      await driver.goto(sites.scanUrl("iron-mist", 12)); // The message would cover the page.
    },
  ],
  [
    "the library shows as cards, in one section per saga",
    async ({ driver, sites, stored, shot }) => {
      const pressIn = (label: string, selector = "button") =>
        until(`click ${label}`, () => driver.clickIn("page", byText(label, selector)));
      const page = <T>(expression: string) => driver.page<T>(expression);
      const cards = () => page<number>('document.querySelectorAll("article").length');
      const all = Object.keys((await stored()).works).length;
      await driver.openOptions("#library");
      await pressIn("Afficher en fiches");
      await until("cards", async () => (await cards()) === Math.min(all, 20));

      // The same saga for the first two works, in their details.
      const names = await page<string[]>(
        '[...document.querySelectorAll("article button[aria-expanded]")].slice(0, 2).map((e) => e.title)',
      );
      const openCard = (name: string) =>
        until(`open ${name}`, () =>
          driver.clickIn(
            "page",
            `[...document.querySelectorAll("article button[aria-expanded]")].find((e) => e.title === ${JSON.stringify(name)})`,
          ),
        );
      for (const name of names) {
        await openCard(name);
        await until("saga typed", () =>
          page<boolean>(
            `(() => { const e = document.querySelector("section[aria-label] input[list]"); if (!e || !e.closest("section").getAttribute("aria-label").includes(${JSON.stringify(name)})) return false; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "Marées"); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
          ),
        );
        await Bun.sleep(100);
        await page("(document.activeElement.blur(), true)");
        await until("saga saved", async () =>
          Object.values((await stored()).works).some((work) => work.title === name && work.saga),
        );
      }
      await shot("40-card-details");
      equal("one saga", (await stored()).sagas.filter((saga) => saga.title === "Marées").length, 1);
      await openCard(names[1] ?? "");
      const groupBy = async (choice: string) => {
        await pressIn("Regrouper");
        await pressIn(choice, "[role=menuitemradio]");
        await until(
          "menu closed",
          async () => !(await page("document.querySelector('[role=menu]')")),
        );
      };
      await groupBy("Saga");
      await until("section", async () =>
        (
          await page<string>(
            "document.querySelector('article').closest('section[aria-labelledby]').innerText",
          )
        ).startsWith("Marées"),
      );
      equal(
        "in the section",
        await page("document.querySelectorAll('section[aria-labelledby] article').length"),
        2,
      );
      await shot("41-sagas");

      // Kept for the next time; nothing overflows the window.
      await driver.openOptions("#library");
      await until("cards again", async () => (await cards()) > 0);
      equal("overflow", await page("document.documentElement.scrollHeight <= innerHeight"), true);
      await pressIn("Afficher en table");
      const band = () =>
        page<string>("document.querySelector('th[scope=rowgroup]')?.innerText ?? ''");
      await until("bands", async () => (await band()).startsWith("Marées"));
      await shot("42-table-sagas");
      equal(
        "the band stays under the headers",
        await page(
          "(() => { const box = document.querySelector('[data-slot=table-container]'); box.style.height = '160px'; box.scrollTop = 60; const band = document.querySelector('th[scope=rowgroup]').getBoundingClientRect().top; const head = document.querySelector('thead').getBoundingClientRect().bottom; box.style.height = ''; return Math.abs(band - head) < 2; })()",
        ),
        true,
      );
      await groupBy("Auteur");
      await shot("43-table-authors");
      await groupBy("Aucun");
      equal("no band", await band(), "");
      await driver.goto(sites.scanUrl("iron-mist", 12)); // The message would cover the page.
    },
  ],
  [
    "a protected list needs its password, in the options and in the panel",
    async ({ driver, sites, sees, press, fill, openPanel, stored, shot }) => {
      const pressIn = (label: string, selector?: string) =>
        until(`click ${label}`, () => driver.clickIn("page", byText(label, selector)));
      const shows = (wanted: string) =>
        until(`page shows "${wanted}"`, async () =>
          (await driver.page<string>("document.body.innerText")).includes(wanted),
        );
      const type = (at: number, value: string) =>
        until(`field ${at}`, () =>
          driver.page<boolean>(
            `(() => { const e = document.querySelectorAll("[role=dialog] input")[${at}]; if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
          ),
        );
      const inPanel = (label: string, selector: string) =>
        until(`panel: ${label}`, () => driver.clickIn("panel", byText(label, selector)));
      const before = Object.keys((await stored()).works).length;
      await driver.openOptions("#settings");
      await pressIn("Nouvelle liste");
      await type(0, "Secret");
      await type(1, "moon");
      await type(2, "moon");
      await Bun.sleep(300);
      await shot("23-create-protected");
      await pressIn("Créer");
      await shows("Protégée");

      await driver.openOptions("#library");
      await pressIn("Sélectionner Iron Mist", "[role=checkbox]");
      await pressIn("Déplacer vers");
      await pressIn("Secret", "[role=menuitem]");
      await type(0, "sun");
      await pressIn("Déplacer", "[role=dialog] button");
      await shows("Mot de passe incorrect.");
      await type(0, "moon");
      await pressIn("Déplacer", "[role=dialog] button");
      await shows("1 œuvre déplacée");

      await driver.goto(sites.scanUrl("iron-mist", 12));
      await openPanel();
      await press("panel", "Changer de liste, Ma lecture");
      await inPanel("Secret", "[role=menuitemradio]");
      await sees("panel", "Ouvrir « Secret »");
      await fill("panel", "input[type=password]", "sun");
      await press("panel", "Ouvrir");
      await sees("panel", "Mot de passe incorrect.");
      await shot("24-unlock");
      await press("panel", "Mot de passe oublié ?");
      await sees("panel", "Choisissez-en un nouveau.");
      await fill("panel", "form > div:nth-of-type(1) input", "star");
      await fill("panel", "form > div:nth-of-type(2) input", "star");
      await shot("25-forgotten");
      await press("panel", "Remplacer et ouvrir");
      await sees("panel", "Ouverte dans cette fenêtre");
      await sees("panel", "Iron Mist");
      await shot("26-open");
      await press("panel", "Verrouiller");
      await until("locked", async () =>
        driver.frame<boolean>(
          "panel",
          `document.body.innerText.includes("Ma lecture") && !document.body.innerText.includes("Vous lisez")`,
        ),
      );

      await driver.openOptions("#library");
      await pressIn("Changer de liste, Ma lecture");
      await pressIn("Secret", "[role=menuitemradio]");
      await type(0, "star");
      await Bun.sleep(300);
      await shot("27-unlock-options");
      await pressIn("Ouvrir", "[role=dialog] button");
      await shows("Verrouiller");
      await pressIn("Sélectionner Iron Mist", "[role=checkbox]");
      await pressIn("Déplacer vers");
      await pressIn("Ma lecture", "[role=menuitem]");
      await pressIn("Déplacer", "[role=dialog] button");
      await shows("1 œuvre déplacée");
      await pressIn("Verrouiller");
      await driver.openOptions("#settings");
      await shows("Sites suivis dans « Ma lecture »");
      await shot("28-settings");
      await pressIn("Supprimer « Secret »");
      await pressIn("Supprimer", "[role=dialog] button");
      await shows("Liste « Secret » supprimée");
      equal("back", Object.keys((await stored()).works).length, before);
      await driver.goto(sites.scanUrl("iron-mist", 12)); // The message would cover the page.
    },
  ],
  [
    "everything is exported to a file and imported in an empty browser",
    async ({ driver, stored, shot }) => {
      const before = await stored();
      await driver.openOptions("#settings");
      const click = (label: string) =>
        until(`click ${label}`, () => driver.clickIn("page", byText(label, "button")));
      await until("settings", () => driver.page(`Boolean(${byText("Exporter", "button")})`));
      // The file stays in the page instead of being downloaded.
      await driver.page(
        "(URL.createObjectURL = (blob) => { blob.text().then((text) => { window.savedFile = text; }); return 'blob:x'; }, HTMLAnchorElement.prototype.click = () => {}, true)",
      );
      await click("Exporter");
      const file = await until("file", () => driver.page<string>("window.savedFile"));
      await driver.page("(globalThis.browser ?? chrome).storage.local.clear().then(() => true)");
      await driver.openOptions("#settings");
      equal("emptied", Object.keys((await stored()).works).length, 0);
      await driver.openOptions("#settings");
      await until("settings", () => driver.page(`Boolean(${byText("Importer", "button")})`));
      await driver.page(
        `(() => { const files = new DataTransfer(); files.items.add(new File([${JSON.stringify(file)}], "backup.json", { type: "application/json" })); const input = document.querySelector("input[type=file]"); input.files = files.files; input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
      );
      await until("dialog", () => driver.page("Boolean(document.querySelector('[role=dialog]'))"));
      await Bun.sleep(400);
      await shot("11-import-file");
      await until("import", () =>
        driver.clickIn(
          "page",
          "[...document.querySelectorAll('[role=dialog] button')].find((e) => e.textContent === 'Importer')",
        ),
      );
      await until("imported", () =>
        driver.page<boolean>("document.body.innerText.includes('Import terminé')"),
      );
      await shot("12-imported");
      const after = await stored();
      const content = ({ works, tags, sites, ignored }: StoredLibrary) => {
        const sorted = Object.entries(works).toSorted(([a], [b]) => a.localeCompare(b));
        return [sorted, tags, sites, ignored];
      };
      if (!Bun.deepEquals(content(after), content(before))) {
        throw new Error(
          `different after the import:\n${JSON.stringify(content(before))}\n${JSON.stringify(content(after))}`,
        );
      }
    },
  ],
  [
    "chapters added one under the other are counted while scrolling",
    async ({ driver, sites, sees, press, openPanel, work }) => {
      await driver.goto(`${sites.scan}/manga/endless-tide/1`);
      await openPanel();
      await press("panel", "Suivre");
      await press("toast", "Suivre");
      await sees("toast", "Ajoutée à votre liste");
      // Three chapters of 2700 px, like a reader would.
      for (let y = 300; y <= 6_600; y += 300) {
        await driver.page(`(scrollTo(0, ${y}), true)`);
        await Bun.sleep(350);
      }
      await Bun.sleep(1_500);
      equal("address", new URL(await driver.url()).pathname, "/manga/endless-tide/3");
      const { readThrough, extra } = await work("Endless Tide");
      equal("read", [readThrough, extra], [2, []]);
    },
  ],
  [
    "French by default in an English browser, English when chosen",
    async ({ driver, sites, sees, openPanel, shot }) => {
      equal("browser", (await driver.page<string>("navigator.language")).slice(0, 2), "en");
      await driver.openOptions("#settings");
      const shows = (text: string) =>
        until(`shows ${text}`, () =>
          driver.page<boolean>(`document.body.innerText.includes(${JSON.stringify(text)})`),
        );
      const choose = (language: string) =>
        driver.page(
          `(async () => { const { storage } = globalThis.browser ?? chrome; const { settings } = await storage.local.get("settings"); await storage.local.set({ settings: { theme: "system", offer: "pages", docked: false, ...settings, language: "${language}" } }); return true; })()`,
        );
      await shows("Sites suivis");
      await shot("13-language");
      await choose("en");
      await shows("Followed sites");
      equal("page", await driver.page("document.documentElement.lang"), "en");
      await driver.goto(`${sites.scan}/news/server-update-2026`);
      await openPanel();
      await sees("panel", "Open the library");
      await driver.openOptions("#settings");
      await choose("fr");
      await shows("Sites suivis");
    },
  ],
  [
    "an import keeps the authors and the status of each book",
    async ({ driver, sites, sees, press, stored, openPanel, shot }) => {
      await driver.goto(`${sites.scan}/shelf`);
      await openPanel();
      await press("panel", "Ajouter ou importer");
      await until("import tab", () =>
        driver.clickIn("panel", byText("Importer une liste", "button, [role=tab]")),
      );
      await press("panel", "Analyser la page");
      await sees("panel", "3 œuvres trouvées");
      await sees("panel", "Selon la page");
      await press("panel", "Vérifier les 3 œuvres");
      await sees("panel", "Mara Voss");
      await shot("06-import-authors");
      await press("panel", "Récupérer aussi les tags du site"); // Unchecks it.
      await press("panel", "Importer 3 œuvres");
      await sees("panel", "Import terminé");
      const added = Object.values((await stored()).works).filter((item) =>
        ["Paper Harbour", "Salt and Ash", "The Quiet Mill"].includes(item.title),
      );
      equal(
        "authors and status",
        added.map((item) => `${item.title} ${item.authors} ${item.state}`).toSorted(),
        [
          "Paper Harbour Mara Voss done",
          "Salt and Ash Tomo Ishida reading",
          "The Quiet Mill Élise Marchand todo",
        ],
      );
    },
  ],
];

async function runBrowser(name: string): Promise<boolean> {
  const sites = startFixtures();
  const driver =
    name === "firefox"
      ? await launchFirefox(join(ROOT, ".output/e2e/firefox.zip"))
      : name === "opera"
        ? await launchChrome(join(ROOT, ".output/e2e/opera-mv3"), "opera")
        : await launchChrome(join(ROOT, ".output/e2e/chrome-mv3"));
  const t = tools(driver, sites);
  let ok = true;
  try {
    for (const [title, run] of JOURNEY) {
      try {
        await run(t);
        console.info(`✔ ${name}: ${title}`);
      } catch (error) {
        ok = false;
        const frames = await Promise.all([t.text("toast"), t.text("panel")]).catch(() => []);
        console.info(
          `✖ ${name}: ${title}\n    ${String(error)}\n    url: ${await driver.url().catch(() => "?")}\n    toast: ${frames[0]?.slice(0, 300)}\n    panel: ${frames[1]?.slice(0, 300)}`,
        );
        await t
          .shot(`failed-${JOURNEY.findIndex(([other]) => other === title) + 1}`)
          .catch(() => {});
      }
    }
    const errors = [...new Set(await driver.errors())];
    if (errors.length > 0) {
      ok = false;
      console.info(`✖ ${name}: errors in the console\n    ${errors.join("\n    ")}`);
    }
  } finally {
    await driver.close();
    await sites.stop();
  }
  return ok;
}

await mkdir(SHOTS, { recursive: true });
const wanted = process.argv.slice(2);
const results = await Promise.all(
  (wanted.length > 0 ? wanted : ["chrome", "firefox", "opera"]).map((name) => runBrowser(name)),
);
process.exit(results.every(Boolean) ? 0 : 1);
