import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { applyCommand, type Command, commandSchema } from "@/lib/commands";
import { libraryItemOf, listsItem, windowListsItem } from "@/lib/lists";
import { EMPTY_LIBRARY, type Library, type ScannedList } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { libraryItem, panelView, tabStates } from "@/lib/storage";
import { EMPTY_TAB, type TabState } from "@/lib/tab-state";
import { makeAnalysis, makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { App } from "./App";

/** Replaces the background: commands are applied, what is opened is recorded. */
let commands: Command[] = [];
let opened: { tabId: number; workId: string; newTab: boolean }[] = [];
let scanned: ScannedList[] | Promise<ScannedList[]> = [];
let siteTags: Record<string, string[]> = {};

async function answer(type: string, data: unknown): Promise<unknown> {
  if (type === "library.run") {
    const command = commandSchema.parse(data);
    commands.push(command);
    await libraryItem.setValue(applyCommand(await libraryItem.getValue(), command, 50));
    return { undo: "undo" };
  }
  if (type === "nav.openWork") {
    opened.push(data as (typeof opened)[number]);
    return true;
  }
  if (type === "page.tags") {
    return siteTags[(data as { url?: string }).url ?? "page"] ?? [];
  }
  return { "tab.id": 1, "page.scan": scanned }[type];
}

beforeEach(async () => {
  commands = [];
  opened = [];
  scanned = [];
  siteTags = {};
  sessionStorage.clear();
  await panelView.setValue(null);
  spyOn(messaging, "sendMessage").mockImplementation(answer as typeof messaging.sendMessage);
});

afterEach(() => {
  cleanup();
  mock.restore();
});

const iron = makeWork({
  id: "iron",
  title: "Brume de fer",
  altTitles: ["Iron Mist"],
  readThrough: 7,
  total: 12,
  lastReadAt: 5,
  tags: ["steampunk"],
  sources: [makeSource()],
});
const kitsune = makeWork({ id: "kitsune", title: "Kitsune 404", readThrough: 3, lastReadAt: 9 });
const library: Library = {
  ...EMPTY_LIBRARY,
  works: { iron, kitsune },
  sites: [makeSite()],
  tags: [{ value: "steampunk", label: "Steampunk" }],
};

async function show(tab: Partial<TabState> = {}, given = library) {
  await libraryItem.setValue(given);
  await tabStates.setValue({ "1": { ...EMPTY_TAB, panelOpen: true, ...tab } });
  const view = render(<App framed />);
  await screen.findByRole("heading", { name: /Ma lecture/ });
  return view;
}
const openSheet = async (title: string) => {
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(`fiche de ${title}`) }));
  await screen.findByRole("heading", { name: title });
};
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));
const openFold = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const openAdd = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Ajouter ou importer" }));
};

test("shows nothing in a frame that the user did not open", async () => {
  await libraryItem.setValue(library);
  await tabStates.setValue({ "1": { ...EMPTY_TAB, panelOpen: false } });
  const { container } = render(<App framed />);
  await Bun.sleep(30);
  expect(container.innerHTML).toBe("");
});

test("opens a work in this tab, or in a new one with ctrl or a middle click", async () => {
  await show();
  const play = await screen.findByRole("button", { name: "Lire le chapitre 8, Brume de fer" });
  fireEvent.click(play);
  fireEvent.click(play, { ctrlKey: true });
  fireEvent(play, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  await waitFor(() =>
    expect(opened).toEqual([
      { tabId: 1, workId: "iron", newTab: false },
      { tabId: 1, workId: "iron", newTab: true },
      { tabId: 1, workId: "iron", newTab: true },
    ]),
  );
});

test("searches all works, with their other titles", async () => {
  await show();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "iron" } });
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
  await screen.findByText("Aucune œuvre ici.");
});

test("shows the live page of the work being read", async () => {
  await show({ workId: "iron", siteId: "site", chapter: 8, page: 3, pages: 20 });
  expect(screen.getByText("Vous lisez")).toBeTruthy();
  expect(screen.getByText("Ch. 8, page 3 sur 20")).toBeTruthy();
  // Neither resumed from there, nor shown a second time in the list.
  expect(screen.queryByRole("button", { name: /Brume de fer$/ })?.textContent).toContain(
    "Vous lisez",
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  await openSheet("Brume de fer");
  expect(screen.queryByRole("button", { name: "Lire le chapitre 8" })).toBeNull();
});

test("the last reading is not shown as the current one", async () => {
  await show();
  await screen.findByText("Kitsune 404");
  expect(screen.queryByText("Vous lisez")).toBeNull();
});

test("keeps the type and the filters for the next page", async () => {
  const types = [
    { id: "manga", name: "Manga" },
    { id: "novel", name: "Novel" },
  ];
  const works = { iron: { ...iron, typeId: "manga" }, kitsune: { ...kitsune, typeId: "novel" } };
  await show({}, { ...library, types, works });
  fireEvent.click(await screen.findByRole("button", { name: "Manga" }));
  expect(screen.queryByText("Kitsune 404")).toBeNull();
  openFold(/^Filtres/);
  fireEvent.click(screen.getByRole("checkbox", { name: /favoris/i }));
  await screen.findByText("Aucune œuvre ici.");
  await waitFor(async () =>
    expect(await panelView.getValue()).toMatchObject({ tab: "manga", favorites: true }),
  );
  cleanup();
  render(<App framed />);
  await screen.findByRole("button", { name: "Filtres 1" });
  expect(screen.getByRole("button", { name: "Manga" }).getAttribute("aria-pressed")).toBe("true");
});

test("offers to follow the unknown work of the page, unless it was refused", async () => {
  const analysis = makeAnalysis({ title: "Nouvelle", key: "/n" });
  await show({ analysis, siteId: "site" });
  expect(screen.getByText("Nouvelle")).toBeTruthy();
  cleanup();
  const refused = { id: "i", title: "Nouvelle", siteId: "site", key: "/n", externalIds: {}, at: 1 };
  await show({ analysis, siteId: "site" }, { ...library, ignored: [refused] });
  await waitFor(() => expect(screen.queryByText("Nouvelle")).toBeNull());
});

test("adds a tag once, whatever its case, accents and spaces", async () => {
  await show();
  await openSheet("Brume de fer");
  openTab("Infos");
  fireEvent.click(screen.getByRole("button", { name: /Choisir des tags/ }));
  const field = screen.getByRole("textbox", { name: "Chercher ou créer un tag" });
  const add = (value: string) => {
    fireEvent.change(field, { target: { value } });
    fireEvent.submit(field);
  };
  add("STEAM punk");
  add("Le soir");
  await screen.findByRole("button", { name: "Retirer le tag Le soir" });
  expect((await libraryItem.getValue()).works["iron"]?.tags).toEqual(["steampunk", "lesoir"]);
});

test("saves the note when the field is left, and when the sheet is closed", async () => {
  await show();
  await openSheet("Brume de fer");
  openFold(/^Commentaire/);
  const note = screen.getByRole("textbox", { name: "Commentaire" });
  fireEvent.change(note, { target: { value: "Offert" } });
  fireEvent.blur(note);
  await screen.findByText("Enregistrée");
  fireEvent.change(note, { target: { value: "Offert par Léa" } });
  fireEvent.click(screen.getByRole("button", { name: "Retour à la bibliothèque" }));
  await waitFor(() =>
    expect(commands.at(-1)).toMatchObject({ id: "iron", patch: { note: "Offert par Léa" } }),
  );
});

test("marks chapters and corrects the progress", async () => {
  await show();
  await openSheet("Brume de fer");
  openFold(/^Chapitres/);
  fireEvent.click(screen.getByRole("checkbox", { name: "Chapitre 8 lu" }));
  await screen.findByText("8 chapitres lus sur 12");
  const fix = screen.getByLabelText("J’ai lu jusqu’au chapitre");
  fireEvent.change(fix, { target: { value: "13" } });
  fireEvent.submit(fix);
  expect(screen.getByRole("alert").textContent).toBe("Saisissez un nombre de 0 à 12.");
  fireEvent.change(fix, { target: { value: "4" } });
  fireEvent.submit(fix);
  await screen.findByText("4 chapitres lus sur 12");
});

test("imports the lists of the page after a review", async () => {
  scanned = [
    {
      name: "Reading",
      state: "reading",
      works: [
        {
          title: "Sept Phares",
          key: "/p",
          url: "https://a.test/p",
          cover: null,
          read: 2,
          total: 9,
          authors: ["Mara Voss"],
          state: null,
        },
        {
          title: "Work",
          key: "/w",
          url: "https://a.test/w",
          cover: null,
          read: 1,
          total: 12,
          authors: [],
          state: null,
        },
      ],
    },
  ];
  await show(
    // The page has just opened: its site is not in the state of the tab yet.
    { analysis: makeAnalysis({ kind: "other", key: null }), siteId: null },
    {
      ...library,
      works: { iron },
    },
  );
  await openAdd();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Importer une liste" }));
  fireEvent.click(await screen.findByRole("button", { name: "Analyser la page" }));
  fireEvent.click(await screen.findByRole("button", { name: "Vérifier les 2 œuvres" }));
  siteTags = { "https://a.test/p": ["Steam-punk", "Mystery", "Drama"] };
  const rows = screen.getAllByRole("listitem");
  expect(rows.map((row) => within(row).getByRole("checkbox"))).toHaveLength(2);
  expect(rows.at(0)?.textContent).toContain("Mara Voss");
  expect(rows.at(1)?.textContent).toContain("Déjà suivie, on garde le ch. 7");
  fireEvent.click(screen.getByRole("button", { name: "Récupérer les tags" }));
  // Iron Mist has tags already: its page is not read.
  await screen.findByText(/Œuvres avec des tags : 1 sur 1/);
  fireEvent.click(screen.getByRole("button", { name: /^Mystery/ }));
  fireEvent.click(screen.getByRole("button", { name: "Importer 2 œuvres" }));
  await screen.findByText("1 œuvre ajoutée, 1 mise à jour");
  const { works, tags } = await libraryItem.getValue();
  expect(Object.values(works).map((work) => [work.title, work.tags])).toEqual([
    ["Brume de fer", ["steampunk"]],
    ["Sept Phares", ["steampunk", "mystery"]],
  ]);
  expect(tags.map(({ label }) => label)).toEqual(["Steampunk", "Mystery"]);
});

test("a scan that ends after the import does not bring its lists back", async () => {
  const work = { title: "Sept Phares", key: "/p", url: "https://a.test/p", cover: null };
  const lists: ScannedList[] = [
    {
      name: "Reading",
      state: "reading",
      works: [{ ...work, read: 2, total: 9, authors: [], state: null }],
    },
  ];
  scanned = lists;
  const analysis = makeAnalysis({ kind: "other", key: null });
  await show({ analysis, siteId: "site" });
  await openAdd();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Importer une liste" }));
  fireEvent.click(await screen.findByRole("button", { name: "Analyser la page" }));
  await screen.findByRole("button", { name: "Vérifier l’œuvre" });
  const late = Promise.withResolvers<ScannedList[]>();
  scanned = late.promise;
  const next = { ...analysis, url: "https://a.test/list/2" };
  await tabStates.setValue({
    "1": { ...EMPTY_TAB, panelOpen: true, analysis: next, siteId: "site" },
  });
  await screen.findByRole("button", { name: "Analyse en cours…" });
  fireEvent.click(screen.getByRole("button", { name: "Recommencer" }));
  await act(async () => late.resolve(lists));
  expect(screen.queryByRole("button", { name: "Vérifier l’œuvre" })).toBeNull();
  expect(sessionStorage.getItem("import")).toBeNull();
});

test("adds the work of the page with the tags of the site", async () => {
  siteTags = { page: ["Steampunk", "Romance"] };
  await show({ analysis: makeAnalysis({ title: "Sept Phares", key: "/n" }), siteId: "site" });
  await openAdd();
  fireEvent.click(await screen.findByRole("button", { name: "Romance" }));
  fireEvent.click(screen.getByRole("button", { name: "Ajouter à ma liste" }));
  await waitFor(async () => {
    const { works } = await libraryItem.getValue();
    const added = Object.values(works).find(({ title }) => title === "Sept Phares");
    expect(added?.tags).toEqual(["steampunk", "romance"]);
  });
});

test("fills the form with the element targeted in the page", async () => {
  const analysis = makeAnalysis({ title: "Mauvais titre", key: "/n" });
  await show({ analysis, siteId: "site" });
  await openAdd();
  const title = await screen.findByLabelText("Titre");
  expect(title).toHaveProperty("value", "Mauvais titre");
  const picked = { selector: "h1", image: null, number: null, at: 1 };
  await tabStates.setValue({
    "1": {
      ...EMPTY_TAB,
      panelOpen: true,
      analysis,
      siteId: "site",
      picked: { ...picked, target: "title", text: "Bon titre" },
    },
  });
  await waitFor(() => expect(title).toHaveProperty("value", "Bon titre"));
  fireEvent.click(screen.getByRole("button", { name: "Ajouter à ma liste" }));
  await waitFor(() =>
    expect(commands).toMatchObject([{ works: [{ title: "Bon titre", readThrough: 7 }] }]),
  );
});

test("checks several tags of the stored list, and creates one", async () => {
  const tags = [...library.tags, { value: "seinen", label: "Seinen" }];
  await show({}, { ...library, tags });
  await openSheet("Kitsune 404");
  openTab("Infos");
  fireEvent.click(screen.getByRole("button", { name: /Choisir des tags/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Seinen" }));
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: "Seinen" }).getAttribute("aria-checked")).toBe(
      "true",
    ),
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Steampunk" }));
  // This fake background has no queue, unlike the real one: one change at a time.
  await screen.findByRole("button", { name: "Retirer le tag Steampunk" });
  const field = screen.getByRole("textbox", { name: "Chercher ou créer un tag" });
  // Same value as a known tag: nothing to create.
  fireEvent.change(field, { target: { value: "SEI NEN" } });
  expect(screen.queryByRole("button", { name: /^Créer/ })).toBeNull();
  fireEvent.change(field, { target: { value: "Été" } });
  fireEvent.click(screen.getByRole("button", { name: /^Créer .*Été/ }));
  await screen.findByRole("checkbox", { name: "Été" });
  const stored = await libraryItem.getValue();
  expect(stored.works["kitsune"]?.tags).toEqual(["seinen", "steampunk", "ete"]);
  expect(stored.tags.map((tag) => tag.value)).toEqual(["steampunk", "seinen", "ete"]);
  fireEvent.click(screen.getByRole("checkbox", { name: "Seinen" }));
  await waitFor(async () =>
    expect((await libraryItem.getValue()).works["kitsune"]?.tags).toEqual(["steampunk", "ete"]),
  );
});

describe("open site, in the browser's side panel", () => {
  const original = { tabs: fakeBrowser.tabs, permissions: fakeBrowser.permissions };
  afterEach(() => {
    cleanup(); // Before the events are put back.
    Object.assign(fakeBrowser, original);
  });
  const event = { addListener: () => {}, removeListener: () => {} };

  /** `url` undefined: hidden by the browser. */
  async function showBeside(url: string | undefined, granted = true) {
    const request = mock(async (_wanted: object) => granted);
    Object.assign(fakeBrowser, {
      tabs: { onUpdated: event, get: async () => ({ id: 1, url }) },
      permissions: {
        onAdded: event,
        onRemoved: event,
        request,
        contains: async ({ permissions }: { permissions?: string[] }) => !permissions,
      },
    });
    await libraryItem.setValue(library);
    await tabStates.setValue({});
    render(<App framed={false} />);
    await screen.findByRole("heading", { name: /Ma lecture/ });
    return request;
  }
  const sent = () => (messaging.sendMessage as ReturnType<typeof mock>).mock.calls;

  test("a new site is followed in one click", async () => {
    const request = await showBeside("https://www.new.test/w/8");
    await screen.findByText("new.test");
    fireEvent.click(screen.getByRole("button", { name: "Suivre ce site" }));
    expect(request).toHaveBeenCalledWith({ origins: ["https://www.new.test/*"] });
    await waitFor(() =>
      expect(sent()).toContainEqual([
        "site.granted",
        { tabId: 1, origin: "https://www.new.test", granted: true },
      ]),
    );
  });

  test("a site refused by the user is not followed", async () => {
    await showBeside("https://new.test/w/8", false);
    fireEvent.click(await screen.findByRole("button", { name: "Suivre ce site" }));
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Suivre ce site" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(sent().map(([type]) => type)).not.toContain("site.granted");
  });

  test("the address is asked for once when the browser hides it", async () => {
    const request = await showBeside(undefined);
    fireEvent.click(await screen.findByRole("button", { name: "Autoriser" }));
    expect(request).toHaveBeenCalledWith({ permissions: ["tabs"] });
  });

  test("nothing is offered on a followed site or a page of the browser", async () => {
    for (const url of ["https://a.test/w/8", "chrome://newtab/"]) {
      await showBeside(url);
      await Bun.sleep(20);
      expect(screen.queryByRole("region", { name: "Site ouvert" })).toBeNull();
      cleanup();
    }
  });
});

test("saves each field of the work as soon as it is left", async () => {
  await show({}, { ...library, works: { iron: { ...iron, authors: ["Mara Voss"] } } });
  const stored = async () => (await libraryItem.getValue()).works["iron"];
  const write = (label: string, value: string) => {
    const field = screen.getByLabelText(label);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };
  await openSheet("Brume de fer");
  openTab("Infos");
  write("Auteurs", "Mara Voss, Tomo  Ishida");
  await waitFor(async () =>
    expect((await stored())?.authors).toEqual(["Mara Voss", "Tomo Ishida"]),
  );
  write("Auteurs", "");
  await waitFor(async () => expect((await stored())?.authors).toEqual([]));
  write("Dernier chapitre paru", "3");
  await waitFor(() =>
    expect(screen.getAllByRole("alert").some((alert) => alert.textContent)).toBe(true),
  );
  expect((await stored())?.total).toBe(12);
  write("Dernier chapitre paru", "20");
  await waitFor(async () => expect((await stored())?.total).toBe(20));
  write("Titre", " ");
  expect((await stored())?.title).toBe("Brume de fer");
});

test("corrects the title with the element targeted in the page", async () => {
  await show({ analysis: makeAnalysis(), siteId: "site" });
  await openSheet("Brume de fer");
  openTab("Infos");
  const picked = { selector: "h1", image: null, number: null, at: 1 };
  await tabStates.setValue({
    "1": {
      ...EMPTY_TAB,
      panelOpen: true,
      analysis: makeAnalysis(),
      siteId: "site",
      picked: { ...picked, target: "title", text: "Bon titre" },
    },
  });
  await screen.findByRole("heading", { name: "Bon titre" });
  expect(screen.getByLabelText("Titre")).toHaveProperty("value", "Bon titre");
});

test("rates with a slider, and clears the rating", async () => {
  await show();
  await openSheet("Brume de fer");
  const rating = async () => (await libraryItem.getValue()).works["iron"]?.rating;
  const slider = screen.getByRole("slider", { name: "Ma note" });
  fireEvent.change(slider, { target: { value: "3.5" } });
  expect(screen.getByText("3,5 sur 5")).toBeTruthy();
  expect(await rating()).toBeNull();
  fireEvent.keyUp(slider, { key: "ArrowRight" });
  await waitFor(async () => expect(await rating()).toBe(3.5));
  fireEvent.click(await screen.findByRole("button", { name: "Effacer la note" }));
  await waitFor(async () => expect(await rating()).toBeNull());
  await screen.findByText("Pas de note");
});

test("shows the favorites in every state, alone", async () => {
  const works = { iron, kitsune: { ...kitsune, state: "done" as const, favorite: true } };
  await show({}, { ...library, works });
  openFold(/^Filtres/);
  fireEvent.click(screen.getByRole("checkbox", { name: /favoris/i }));
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
  await openSheet("Kitsune 404");
  fireEvent.click(screen.getByRole("button", { name: "Retirer des favoris : Kitsune 404" }));
  await screen.findByRole("button", { name: "Ajouter aux favoris : Kitsune 404" });
});

test("shows the list of the window, and lets another one be chosen", async () => {
  const lists = [
    { id: "main", name: null },
    { id: "evening", name: "Soirée" },
  ];
  await listsItem.setValue(lists);
  const night = makeWork({ id: "night", title: "Nuit d’ambre", lastReadAt: 1 });
  await libraryItemOf("evening").setValue({ ...EMPTY_LIBRARY, works: { night } });
  let current = "main";
  const chosen: unknown[] = [];
  spyOn(messaging, "sendMessage").mockImplementation((async (type: string, data: unknown) => {
    if (type === "list.current") {
      return current;
    }
    if (type === "list.choose") {
      chosen.push(data);
      current = (data as { listId: string }).listId;
      await windowListsItem.setValue({ windows: { "1": current }, moves: 0 });
      return null;
    }
    return answer(type, data);
  }) as typeof messaging.sendMessage);
  await show();
  await screen.findByText("Brume de fer");
  fireEvent.keyDown(screen.getByRole("button", { name: "Changer de liste, Ma lecture" }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Soirée" }));
  await screen.findByText("Nuit d’ambre");
  expect(screen.queryByText("Brume de fer")).toBeNull();
  expect(chosen).toEqual([{ tabId: 1, listId: "evening" }]);
  await listsItem.setValue([{ id: "main", name: null }]);
});

test("asks for the password of a protected list, and locks it again", async () => {
  const digest = { salt: "s", hash: "h", iterations: 1 };
  await listsItem.setValue([
    { id: "main", name: null },
    { id: "evening", name: "Soirée", password: digest },
  ]);
  const night = makeWork({ id: "night", title: "Nuit d’ambre", lastReadAt: 1 });
  await libraryItemOf("evening").setValue({ ...EMPTY_LIBRARY, works: { night } });
  let current = "main";
  let password = "moon";
  spyOn(messaging, "sendMessage").mockImplementation((async (type: string, data: unknown) => {
    const given = data as { listId: string; password?: string };
    if (type === "list.current") {
      return current;
    }
    if (type === "list.protect") {
      password = given.password ?? "";
      return true;
    }
    if (type !== "list.choose") {
      return answer(type, data);
    }
    if (given.listId === "evening" && given.password !== password) {
      return false;
    }
    current = given.listId;
    await windowListsItem.setValue({ windows: { "1": current }, moves: 0 });
    return true;
  }) as typeof messaging.sendMessage);
  await show();
  await screen.findByText("Brume de fer");
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const choose = async () => {
    const menu = screen.getByRole("button", { name: "Changer de liste, Ma lecture" });
    fireEvent.keyDown(menu, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Soirée/ }));
    await screen.findByText("Ouvrir « Soirée »");
  };
  await choose();
  expect(screen.queryByText("Brume de fer")).toBeNull();
  click("Ouvrir");
  await screen.findByText("Saisissez le mot de passe.");
  type("Mot de passe", "sun");
  click("Ouvrir");
  await screen.findByText("Mot de passe incorrect.");
  type("Mot de passe", "moon");
  click("Ouvrir");
  await screen.findByText("Nuit d’ambre");
  click("Verrouiller");
  await screen.findByText("Brume de fer");
  expect(screen.queryByText("Nuit d’ambre")).toBeNull();

  await choose();
  click("Mot de passe oublié ?");
  type("Nouveau mot de passe", "star");
  type("Répéter le mot de passe", "stat");
  click("Remplacer et ouvrir");
  await screen.findByText("Les deux mots de passe sont différents.");
  type("Répéter le mot de passe", "star");
  click("Remplacer et ouvrir");
  await screen.findByText("Nuit d’ambre");
  expect(password).toBe("star");
  await listsItem.setValue([{ id: "main", name: null }]);
});

test("the actions of the header are icons with a name; a work is removed from its sheet", async () => {
  await show();
  for (const name of ["Ancrer", "Ajouter ou importer", "Réglages"]) {
    expect(screen.getByRole("button", { name })).toBeTruthy();
  }
  expect(screen.queryByRole("button", { name: "Retirer de ma liste" })).toBeNull();
  await openSheet("Kitsune 404");
  fireEvent.click(screen.getByRole("button", { name: "Retirer de ma liste" }));
  await waitFor(() => expect(commands).toEqual([{ type: "removeWorks", ids: ["kitsune"] }]));
});

test("the sheet leads to the other versions of the work", async () => {
  const works = {
    iron: { ...iron, typeId: "manga", familyId: "f" },
    kitsune: { ...kitsune, typeId: "novel", familyId: "f" },
  };
  await show({}, { ...library, works });
  await openSheet("Brume de fer");
  openTab("Infos");
  fireEvent.click(await screen.findByRole("button", { name: "Voir la version Kitsune 404" }));
  await screen.findByRole("heading", { name: "Kitsune 404" });
});

test("adds a work as another version of the one with the same title", async () => {
  const works = { iron: { ...iron, typeId: "manga" }, kitsune };
  const sites = [makeSite({ typeId: "novel" })];
  await show(
    { siteId: "site", analysis: makeAnalysis({ title: "Iron Mist", key: "/iron-novel" }) },
    { ...library, works, sites },
  );
  await openAdd();
  const box = await screen.findByRole("checkbox", {
    name: /Une autre version de « Brume de fer »/,
  });
  expect(box.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Ajouter à ma liste" }));
  await waitFor(() => expect(commands.map(({ type }) => type)).toContain("linkVersions"));
  const saved = Object.values((await libraryItem.getValue()).works);
  const added = saved.find((work) => work.title === "Iron Mist");
  expect(added?.typeId).toBe("novel");
  expect(added?.familyId).toBe(saved.find((work) => work.id === "iron")?.familyId ?? "none");
});

test("the filters choose a type, the one of the open site at first", async () => {
  const works = { iron: { ...iron, typeId: "manga" }, kitsune };
  const sites = [makeSite({ typeId: "manga" })];
  await show(
    { siteId: "site", analysis: makeAnalysis({ kind: "other", key: null }) },
    { ...library, works, sites },
  );
  expect(screen.queryByText("Kitsune 404")).toBeNull();
  openFold(/^Filtres/);
  const types = within(screen.getByRole("group", { name: "Type" }));
  expect(types.getByRole("button", { pressed: true }).textContent).toBe("Manga 1");
  expect(screen.queryByRole("checkbox", { name: /saga/i })).toBeNull();
  fireEvent.click(types.getByRole("button", { name: "Novel 0" }));
  fireEvent.click(await screen.findByRole("button", { name: "Voir tous les types" }));
  await screen.findByText("Kitsune 404");
});

test("the way back after a redirection can be hidden", async () => {
  await show({ back: { url: "https://news.test/", title: "News" } });
  expect(screen.getByRole("button", { name: "Revenir à News" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Rester ici, masquer ce retour" }));
  const { calls } = (messaging.sendMessage as ReturnType<typeof mock>).mock;
  await waitFor(() => expect(calls.map(([type]) => type)).toContain("nav.stay"));
});
