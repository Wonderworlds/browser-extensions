import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { browser } from "wxt/browser";
import { createBackup } from "@/lib/backup";
import type { Command } from "@/lib/commands";
import { EMPTY_LIBRARY, type Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { libraryView, settings } from "@/lib/storage";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { DataSection } from "./DataSection";
import { LibraryPage } from "./LibraryPage";
import { SitesSection } from "./SitesSection";
import { TypesSection } from "./TypesSection";
import { TypeTabs } from "./TypeTabs";

let sent: [type: string, data: unknown][] = [];
let send: ReturnType<typeof spyOn>;
const commands = () =>
  sent.flatMap(([type, data]) => (type === "library.run" ? [data as Command] : []));

beforeEach(() => {
  sent = [];
  send = spyOn(messaging, "sendMessage").mockImplementation(((type: string, data: unknown) => {
    sent.push([type, data]);
    return Promise.resolve(type === "library.run" ? { undo: "u" } : true);
  }) as typeof messaging.sendMessage);
});
afterEach(() => {
  cleanup();
  send.mockRestore();
});

const library: Library = {
  ...EMPTY_LIBRARY,
  works: {
    a: makeWork({ id: "a", title: "Alpha", tags: ["roman", "soir"], lastReadAt: 30 }),
    b: makeWork({ id: "b", title: "Beta", tags: ["roman"], lastReadAt: 20 }),
    c: makeWork({ id: "c", title: "Gamma", sources: [], lastReadAt: 10 }),
  },
  tags: [
    { value: "roman", label: "Roman" },
    { value: "soir", label: "Soir" },
  ],
  sites: [makeSite()],
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** Also behind an open menu, where they are hidden from screen readers. */
const titles = () =>
  screen
    .getAllByRole("row", { hidden: true })
    .flatMap((row) => row.querySelector("span[title]")?.textContent ?? []);
/** Opens the menu of a column. */
const column = (name: string) => {
  fireEvent.click(button(new RegExp(`^${name}`)));
  return within(screen.getByRole("dialog", { name: `Trier et filtrer : ${name}` }));
};
const closeMenu = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
const show = (managingTags = false) =>
  render(<LibraryPage library={library} tab="all" managingTags={managingTags} />);

describe("library", () => {
  test("requires every chosen tag, or one of them, and clears the filters", () => {
    show();
    expect(titles()).toEqual(["Alpha", "Beta", "Gamma"]);
    const tags = column("Tags");
    fireEvent.click(tags.getByRole("button", { name: "Roman 2" }));
    expect(titles()).toEqual(["Alpha", "Beta"]);
    fireEvent.click(tags.getByRole("button", { name: "Soir 1" }));
    expect(titles()).toEqual(["Alpha"]);
    fireEvent.click(tags.getByRole("button", { name: "Au moins un" }));
    expect(titles()).toEqual(["Alpha", "Beta"]);
    closeMenu();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2 sur 3 œuvres");
    fireEvent.click(button("Retirer le filtre Tags Roman"));
    expect(titles()).toEqual(["Alpha"]);
    fireEvent.click(button("Effacer les filtres"));
    expect(titles()).toHaveLength(3);
  });

  test("a second click on a tag excludes it, a third one forgets it", () => {
    show();
    const tags = column("Tags");
    fireEvent.click(tags.getByRole("button", { name: "Soir 1" }));
    expect(titles()).toEqual(["Alpha"]);
    fireEvent.click(tags.getByRole("button", { name: "Soir inclus 1" }));
    expect(titles()).toEqual(["Beta", "Gamma"]);
    fireEvent.click(tags.getByRole("button", { name: "Soir exclu 1" }));
    expect(titles()).toHaveLength(3);
    fireEvent.click(tags.getByRole("button", { name: "Roman 2" }));
    fireEvent.click(tags.getByRole("button", { name: "Roman inclus 2" }));
    closeMenu();
    expect(titles()).toEqual(["Gamma"]);
    fireEvent.click(button("Retirer le filtre Tag exclu Roman"));
    expect(titles()).toHaveLength(3);
  });

  test("searches the tags of the menu, without accents or case", () => {
    show();
    const tags = column("Tags");
    const search = tags.getByRole("searchbox", { name: "Chercher un tag" });
    fireEvent.change(search, { target: { value: " RÔM" } });
    expect(tags.getByRole("button", { name: "Roman 2" })).toBeTruthy();
    expect(tags.queryByRole("button", { name: "Soir 1" })).toBeNull();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(tags.getByText("Aucun tag ne correspond.")).toBeTruthy();
  });

  test("adds a favorite, and shows only the favorites", async () => {
    show();
    fireEvent.click(button("Ajouter aux favoris : Beta"));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "editWork", id: "b", patch: { favorite: true } }]),
    );
    fireEvent.click(column("Œuvre").getByRole("checkbox", { name: "Favoris seulement" }));
    closeMenu();
    expect(screen.getByText("Aucune œuvre ne correspond à ces filtres.")).toBeTruthy();
    // The headers stay, to change the filters.
    expect(button("Œuvre filtrée")).toBeTruthy();
  });

  test("the menus of the state, the rating and the sites count the works", () => {
    show();
    const state = column("État");
    expect(state.getByRole("checkbox", { name: "En cours 3" })).toBeTruthy();
    fireEvent.click(state.getByRole("checkbox", { name: "Terminée 0" }));
    closeMenu();
    expect(titles()).toEqual([]);
    fireEvent.click(button("Retirer le filtre État Terminée"));
    fireEvent.click(column("Ma note").getByRole("button", { name: "Sans note 3" }));
    closeMenu();
    expect(button("Retirer le filtre Ma note Sans note")).toBeTruthy();
    fireEvent.click(column("Sites").getByRole("checkbox", { name: "a.test 2" }));
    closeMenu();
    expect(titles()).toEqual(["Alpha", "Beta"]);
  });

  test("rates a work from its row, once released", async () => {
    show();
    const slider = screen.getByRole("slider", { name: "Ma note pour Beta" });
    fireEvent.change(slider, { target: { value: "2" } });
    fireEvent.change(slider, { target: { value: "2.5" } });
    expect(within(slider.closest("tr") as HTMLElement).getByText("2,5")).toBeTruthy();
    expect(commands()).toEqual([]);
    fireEvent.keyUp(slider, { key: "ArrowRight" });
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "editWork", id: "b", patch: { rating: 2.5 } }]),
    );
  });

  test("sorts from the header, by last read at first", () => {
    show();
    const sorted = (name: string) =>
      screen.getByRole("columnheader", { name }).getAttribute("aria-sort");
    expect(sorted("Dernière lecture")).toBe("descending");
    expect(sorted("Tags")).toBeNull();
    fireEvent.click(column("Œuvre").getByRole("button", { name: "De Z à A" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sorted("Œuvre")).toBe("descending");
    expect(sorted("Dernière lecture")).toBe("none");
    expect(titles()).toEqual(["Gamma", "Beta", "Alpha"]);
  });

  test("removes only the selected works that match", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner la page" }));
    fireEvent.click(column("Tags").getByRole("button", { name: "Roman 2" }));
    closeMenu();
    expect(screen.getByText("2 œuvres sélectionnées")).toBeTruthy();
    fireEvent.click(button("Retirer"));
    await waitFor(() => expect(commands()).toEqual([{ type: "removeWorks", ids: ["a", "b"] }]));
  });

  test("a partly checked tag is added to all the works", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner la page" }));
    fireEvent.click(button("Modifier les tags"));
    const pane = within(screen.getByRole("complementary", { name: "Tags de 3 œuvres" }));
    const roman = pane.getByRole("checkbox", { name: /^Roman/ });
    expect(roman.getAttribute("aria-checked")).toBe("mixed");
    fireEvent.click(roman);
    const ids = ["a", "b", "c"];
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "tagWorks", ids, add: ["Roman"], remove: [] }]),
    );
  });

  test("does not offer to create a tag that exists under the same value", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Beta" }));
    fireEvent.click(button("Modifier les tags"));
    const field = screen.getByLabelText("Chercher ou créer un tag");
    fireEvent.change(field, { target: { value: " SOIR " } });
    expect(screen.queryByRole("button", { name: /^Créer/ })).toBeNull();
    fireEvent.change(field, { target: { value: "Seinen" } });
    expect(button(/^Créer/)).toBeTruthy();
  });

  test("renaming to an existing tag offers to merge", async () => {
    show(true);
    fireEvent.click(button("Renommer Soir"));
    fireEvent.change(screen.getByLabelText("Nouveau nom du tag"), { target: { value: "roman" } });
    fireEvent.click(button("Fusionner"));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "renameTag", value: "soir", label: "roman" }]),
    );
  });

  test("deletes several tags at once, found with the search", async () => {
    show(true);
    const pane = within(screen.getByRole("complementary", { name: "Gérer les tags" }));
    const search = pane.getByRole("searchbox", { name: "Chercher un tag" });
    fireEvent.change(search, { target: { value: "soi" } });
    expect(pane.queryByRole("button", { name: "Roman 2" })).toBeNull();
    fireEvent.click(pane.getByRole("button", { name: "Soir 1" }));
    expect(pane.getByRole("status").textContent).toContain("1 œuvre");
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(pane.getByRole("button", { name: "Roman 2" }));
    expect(pane.getByRole("status").textContent).toContain("2 œuvres");
    fireEvent.click(pane.getByRole("button", { name: "Supprimer les 2 tags" }));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "deleteTags", values: ["roman", "soir"] }]),
    );
    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  test("resumes in a new tab, behind with ctrl; a work without address cannot be resumed", async () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "Reprendre Alpha" }));
    fireEvent.click(screen.getByRole("link", { name: "Reprendre Alpha" }), { ctrlKey: true });
    const request = { workId: "a", newTab: true };
    await waitFor(() =>
      expect(sent).toEqual([
        ["nav.openWork", { ...request, front: true }],
        ["nav.openWork", { ...request, front: false }],
      ]),
    );
    expect(screen.queryByRole("link", { name: "Reprendre Gamma" })).toBeNull();
  });

  test("shows 20 works per page, and selects one page or all of them", () => {
    const works = Object.fromEntries(
      Array.from({ length: 60 }, (_, n) => [
        `w${n}`,
        makeWork({ id: `w${n}`, title: `W ${n}`, lastReadAt: 100 - n }),
      ]),
    );
    render(<LibraryPage library={{ ...library, works }} tab="all" managingTags={false} />);
    expect(titles()).toHaveLength(20);
    expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("61");
    fireEvent.click(button("Page 3"));
    expect(screen.getByText("41 à 60 sur 60")).toBeTruthy();
    expect(titles()[0]).toBe("W 40");
    expect(button("Page suivante").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner la page" }));
    expect(screen.getByText("20 œuvres sélectionnées")).toBeTruthy();
    fireEvent.click(button("Sélectionner les 60"));
    expect(screen.getByText("60 œuvres sélectionnées")).toBeTruthy();
    fireEvent.click(column("Œuvre").getByRole("button", { name: "De A à Z" }));
    expect(screen.getByText("1 à 20 sur 60")).toBeTruthy();
  });
});

describe("expanded row", () => {
  const field = (name: string) =>
    within(screen.getByRole("region", { name: /^Fiche/ })).getByLabelText<HTMLInputElement>(name);
  const type = (name: string, value: string) => {
    fireEvent.change(field(name), { target: { value } });
    fireEvent.blur(field(name));
  };
  const expand = (over: Partial<Library["works"][string]> = {}) => {
    const works = { ...library.works, a: { ...makeWork(library.works["a"]), ...over } };
    const page = (value: Library) => <LibraryPage library={value} tab="all" managingTags={false} />;
    const { rerender } = render(page({ ...library, works }));
    fireEvent.click(screen.getByText("Alpha"));
    return (next: Library["works"]) => rerender(page({ ...library, works: next }));
  };

  test("a click on the row opens it, not a click on its controls", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Alpha" }));
    fireEvent.click(button("Ajouter aux favoris : Alpha"));
    expect(screen.queryByRole("region", { name: /^Fiche/ })).toBeNull();
    fireEvent.click(screen.getByText("Alpha"));
    expect(screen.getByRole("region", { name: "Fiche de Alpha" })).toBeTruthy();
    fireEvent.click(button("Déplier Beta"));
    expect(screen.getAllByRole("region", { name: /^Fiche/ })).toHaveLength(1);
    fireEvent.click(button("Replier Beta"));
    expect(screen.queryByRole("region", { name: /^Fiche/ })).toBeNull();
  });

  test("saves each field when it is left, only when it changed", async () => {
    expand({ authors: ["Mara Voss"], total: 12, readThrough: 3 });
    fireEvent.blur(field("Titre"));
    type("Titre", " Alpha 2 ");
    type("Auteurs", "Mara Voss, Rui Senda");
    type("Lu jusqu’au chapitre", "5");
    type("Dernier chapitre paru", "");
    type("Commentaire", "Bien");
    await waitFor(() =>
      expect(commands()).toEqual([
        { type: "editWork", id: "a", patch: { title: "Alpha 2" } },
        { type: "editWork", id: "a", patch: { authors: ["Mara Voss", "Rui Senda"] } },
        { type: "setReadThrough", id: "a", chapter: 5 },
        { type: "editWork", id: "a", patch: { total: null } },
        { type: "editWork", id: "a", patch: { note: "Bien" } },
      ]),
    );
  });

  test("refuses an empty title and chapters that contradict each other", () => {
    expand({ total: 12, readThrough: 3 });
    type("Titre", " ");
    expect(screen.getByText("Saisissez un titre.")).toBeTruthy();
    fireEvent.keyDown(field("Titre"), { key: "Escape" });
    expect(field("Titre").value).toBe("Alpha");
    type("Lu jusqu’au chapitre", "13");
    expect(screen.getByText("Saisissez un nombre de 0 à 12.")).toBeTruthy();
    fireEvent.keyDown(field("Lu jusqu’au chapitre"), { key: "Escape" });
    type("Dernier chapitre paru", "2");
    expect(screen.getByText("Le total est plus petit que le chapitre lu.")).toBeTruthy();
    expect(commands()).toEqual([]);
  });

  test("adds and removes a tag", async () => {
    expand();
    fireEvent.change(field("Tags"), { target: { value: "Voyage" } });
    fireEvent.keyDown(field("Tags"), { key: "Enter" });
    fireEvent.click(button("Retirer le tag Soir"));
    await waitFor(() =>
      expect(commands()).toEqual([
        { type: "tagWorks", ids: ["a"], add: ["Voyage"], remove: [] },
        { type: "tagWorks", ids: ["a"], add: [], remove: ["soir"] },
      ]),
    );
  });

  test("links to the page of the work on each site, the last read first", () => {
    const other = { siteId: "gone", url: "https://b.test/alpha", lastReadAt: 5 };
    expand({ sources: [makeSource(), makeSource(other)] });
    const links = within(screen.getByRole("region", { name: /^Fiche/ })).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["b.test", "https://b.test/alpha"],
      ["a.test", "https://a.test/w"],
    ]);
  });

  test("shows the other versions: opens one in its tab, links, creates, unlinks", async () => {
    const a = makeWork({ id: "a", title: "Iron Mist", typeId: "manga", authors: ["Mara Voss"] });
    const b = makeWork({ id: "b", title: "Iron Mist", typeId: "novel", readThrough: 4 });
    const c = makeWork({ id: "c", title: "Red Sand", authors: ["Mara Voss"] });
    const works = { a: { ...a, familyId: "f" }, b: { ...b, familyId: "f" }, c };
    const page = (tab: string) => (
      <LibraryPage library={{ ...library, works }} tab={tab} managingTags={false} />
    );
    const { rerender } = render(page("manga"));
    fireEvent.click(screen.getByText("Iron Mist"));
    const versions = () => within(screen.getByRole("region", { name: "Même œuvre, autres types" }));
    expect(versions().getAllByRole("listitem")).toHaveLength(1);
    expect(versions().getByText("Novel")).toBeTruthy();

    fireEvent.click(button("Associer une version"));
    expect(screen.getAllByRole("option").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Red Sand"),
    ]);
    fireEvent.click(screen.getByRole("option"));
    await waitFor(() => expect(commands()).toHaveLength(1));
    expect(commands()[0]).toMatchObject({ type: "linkVersions", id: "a", otherId: "c" });
    fireEvent.click(await screen.findByRole("button", { name: "Associer une version" }));
    expect(screen.queryByRole("button", { name: "Créer la version Novel" })).toBeNull();
    fireEvent.click(button("Créer la version Webtoon"));
    await waitFor(() => expect(commands()).toHaveLength(2));
    expect(commands()[1]).toMatchObject({ type: "addVersion", id: "a", typeId: "webtoon" });
    fireEvent.click(button("Dissocier la version Iron Mist"));
    await waitFor(() => expect(commands()[2]).toEqual({ type: "unlinkVersion", id: "b" }));

    fireEvent.click(button("Voir la version Iron Mist"));
    expect(location.hash).toBe("#library/novel");
    rerender(page("novel"));
    expect(field("Lu jusqu’au chapitre").value).toBe("4");
    location.hash = "";
  });

  test("the rows keep their places while they are edited", () => {
    const update = expand();
    const works = library.works;
    update({ ...works, c: { ...makeWork(works["c"]), lastReadAt: 99 } });
    expect(titles()).toEqual(["Alpha", "Beta", "Gamma"]);
    fireEvent.click(button("Replier Alpha"));
    expect(titles()).toEqual(["Alpha", "Beta", "Gamma"]);
    fireEvent(document, new Event("visibilitychange"));
    expect(titles()).toEqual(["Gamma", "Alpha", "Beta"]);
  });
});

describe("types", () => {
  const typed: Library = {
    ...library,
    works: {
      a: makeWork({ id: "a", title: "Alpha", typeId: "manga", lastReadAt: 30 }),
      b: makeWork({ id: "b", title: "Beta", typeId: "novel", lastReadAt: 20 }),
      c: makeWork({ id: "c", title: "Gamma", lastReadAt: 10 }),
    },
  };
  const page = (tab: string) => <LibraryPage library={typed} tab={tab} managingTags={false} />;

  test("each tab has its table; the search stays, and tells where the results are", () => {
    const { rerender } = render(page("all"));
    expect(titles()).toHaveLength(3);
    expect(screen.getByRole("columnheader", { name: "Type" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Alpha" }));
    rerender(page("manga"));
    expect(titles()).toEqual(["Alpha"]);
    expect(screen.queryByRole("columnheader", { name: "Type" })).toBeNull();
    expect(screen.queryByText("1 œuvre sélectionnée")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "beta" } });
    expect(screen.getByRole("link", { name: "1 dans Novel" }).getAttribute("href")).toBe(
      "#library/novel",
    );
    rerender(page("novel"));
    expect(titles()).toEqual(["Beta"]);
    rerender(page("webtoon"));
    expect(screen.getByText("Aucune œuvre dans cet onglet.")).toBeTruthy();
  });

  test("changes the type of the selected works", async () => {
    render(page("all"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Gamma" }));
    fireEvent.keyDown(button("Changer de type"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Webtoon" }));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "setType", ids: ["c"], typeId: "webtoon" }]),
    );
  });

  test("the tabs become a menu above five types", async () => {
    const extra = ["BD", "Comics", "Manhua"].map((name) => ({ id: name, name }));
    const tabs = (count: number) => (
      <TypeTabs
        library={{ ...typed, types: [...typed.types, ...extra.slice(0, count)] }}
        current="manga"
      />
    );
    const { rerender } = render(tabs(2));
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Tout 3",
      "Manga 1",
      "Webtoon 0",
      "Novel 1",
      "BD 0",
      "Comics 0",
      "Sans type 1",
    ]);
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Manga 1");
    rerender(tabs(3));
    expect(screen.getAllByRole("link")).toHaveLength(1);
    fireEvent.keyDown(button("Choisir un type, Manga"), { key: "Enter" });
    expect(await screen.findAllByRole("menuitem")).toHaveLength(8);
  });

  test("adds a type and opens its tab, but not twice the same", async () => {
    render(<TypeTabs library={typed} current="all" />);
    fireEvent.click(button("Ajouter un type"));
    const field = screen.getByLabelText("Nom du type");
    fireEvent.change(field, { target: { value: " MANGÀ " } });
    fireEvent.click(button("Ajouter"));
    expect(screen.getByRole("alert").textContent).toBe("Ce type existe déjà.");
    fireEvent.change(field, { target: { value: "BD" } });
    fireEvent.click(button("Ajouter"));
    await waitFor(() => expect(commands()).toMatchObject([{ type: "addType", name: "BD" }]));
    const [command] = commands();
    const id = command?.type === "addType" ? command.id : "";
    await waitFor(() => expect(location.hash).toBe(`#library/${id}`));
    location.hash = "";
  });

  test("removes an unused type at once, and asks what to do of a used one", async () => {
    render(<TypesSection library={typed} />);
    fireEvent.click(button("Supprimer « Webtoon »"));
    expect(commands()).toEqual([{ type: "removeType", id: "webtoon", to: null }]);
    fireEvent.click(button("Supprimer « Manga »"));
    expect(screen.getByRole("dialog").textContent).toContain("1 œuvre a ce type");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Supprimer" }));
    await waitFor(() =>
      expect(commands().at(-1)).toEqual({ type: "removeType", id: "manga", to: null }),
    );
  });

  test("offers the type of a site to its works that have none", async () => {
    const sites = [makeSite({ typeId: "manga" })];
    render(<SitesSection library={{ ...typed, sites }} blocked={[]} />);
    expect(screen.getByText(/· Manga$/)).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(button("Détails de a.test"));
    expect(screen.getByRole("combobox", { name: "Type par défaut de a.test" })).toBeTruthy();
    fireEvent.click(button("Classer en Manga les œuvres sans type de a.test"));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "setType", ids: ["c"], typeId: "manga" }]),
    );
  });
});

describe("sites", () => {
  const field = () => screen.getByLabelText("Ajouter un site par son adresse");

  test("asks for the permission in the click, then follows the site", async () => {
    const request = spyOn(browser.permissions, "request").mockImplementation(
      (async () => true) as never,
    );
    render(<SitesSection library={library} blocked={[]} />);
    fireEvent.change(field(), { target: { value: "comix.li/title/x" } });
    fireEvent.click(button("Ajouter"));
    expect(request).toHaveBeenCalledWith({ origins: ["https://comix.li/*"] });
    await waitFor(() =>
      expect(sent).toEqual([["site.granted", { origin: "https://comix.li", granted: true }]]),
    );
    request.mockRestore();
  });

  test("explains a wrong or known address", () => {
    render(<SitesSection library={library} blocked={[]} />);
    fireEvent.change(field(), { target: { value: "https://a.test/z" } });
    fireEvent.click(button("Ajouter"));
    expect(screen.getByRole("alert").textContent).toBe("a.test est déjà dans vos sites.");
  });
});

describe("import", () => {
  const choose = (content: string) => {
    render(<DataSection library={library} blocked={[]} />);
    fireEvent.change(screen.getByLabelText("Fichier d’export à importer"), {
      target: { files: [new File([content], "x.json")] },
    });
  };
  const file: Library = {
    ...EMPTY_LIBRARY,
    works: { d: makeWork({ id: "d", title: "Delta", sources: [makeSource({ key: "/d" })] }) },
  };
  const content = JSON.stringify(createBackup(file, settings.fallback, new Date()));

  test("refuses another file", async () => {
    choose("{}");
    expect((await screen.findByRole("alert")).textContent).toContain("n’est pas un export");
  });

  test("shows a summary, then merges by default", async () => {
    choose(content);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Nouvelles").nextSibling?.textContent).toBe("1");
    expect(commands()).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Importer" }));
    await waitFor(() =>
      expect<unknown[]>(commands()).toEqual([
        { type: "importLibrary", listId: "main", library: file, mode: "merge" },
      ]),
    );
  });

  test("warns before replacing", async () => {
    choose(content);
    fireEvent.click(await screen.findByRole("radio", { name: "Remplacer" }));
    expect(screen.getByRole("alert").textContent).toContain("Les 3 œuvres");
    expect(button("Remplacer ma bibliothèque")).toBeTruthy();
  });
});

describe("cards", () => {
  const tides = { id: "tides", title: "Tides" };
  const withSaga: Library = {
    ...library,
    sagas: [tides],
    works: {
      ...library.works,
      a: makeWork({ id: "a", title: "Alpha", saga: { id: "tides", volume: 2 }, lastReadAt: 30 }),
      c: makeWork({ id: "c", title: "Gamma", saga: { id: "tides", volume: 1 }, lastReadAt: 10 }),
    },
  };
  const cards = () =>
    screen.getAllByRole("article").map((card) => card.querySelector("button[title]")?.textContent);
  const showCards = async (value = withSaga) => {
    render(<LibraryPage library={value} tab="all" managingTags={false} />);
    fireEvent.click(button("Afficher en fiches"));
    await waitFor(async () => expect((await libraryView.getValue()).layout).toBe("cards"));
  };
  const groupBy = async (now: string, next: RegExp) => {
    fireEvent.keyDown(button(`Regrouper : ${now}`), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: next }));
  };
  afterEach(() => libraryView.removeValue());

  test("the table has a band per saga, which folds and selects its works", async () => {
    render(<LibraryPage library={withSaga} tab="all" managingTags={false} />);
    await groupBy("Aucun", /^Saga 1/);
    expect(titles()).toEqual(["Gamma", "Alpha", "Beta"]);
    const select = () => screen.getByRole("checkbox", { name: "Sélectionner la section Tides" });
    fireEvent.click(select());
    expect(screen.getByText("2 œuvres sélectionnées")).toBeTruthy();
    expect(select().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(select());
    expect(screen.queryByText("2 œuvres sélectionnées")).toBeNull();
    fireEvent.click(button(/^Tides 2 œuvres/));
    expect(titles()).toEqual(["Beta"]);
    fireEvent.keyDown(button("Regrouper : Saga"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Tout replier" }));
    expect(titles()).toEqual([]);
  });

  test("a work with two authors is in both sections, open in one of them", async () => {
    const authors = ["Mara Voss", "Rui Senda"];
    const works = {
      a: makeWork({ id: "a", title: "Alpha", authors, lastReadAt: 1 }),
      b: makeWork({ id: "b", title: "Beta", authors: ["Mara Voss"], lastReadAt: 3 }),
      c: makeWork({ id: "c", title: "Gamma", authors: ["Rui Senda"], lastReadAt: 2 }),
    };
    render(<LibraryPage library={{ ...library, works }} tab="all" managingTags={false} />);
    await groupBy("Aucun", /^Auteur 2/);
    expect(titles()).toEqual(["Beta", "Alpha", "Gamma", "Alpha"]);
    expect(screen.getByText("1 à 3 sur 3")).toBeTruthy();
    const [, second] = screen.getAllByRole("button", { name: "Déplier Alpha" });
    if (second) {
      fireEvent.click(second);
    }
    expect(screen.getAllByRole("region", { name: /Alpha/ })).toHaveLength(1);
    fireEvent.click(button(/^Rui Senda/));
    expect(screen.queryByRole("region", { name: /Alpha/ })).toBeNull();
    expect(titles()).toEqual(["Beta", "Alpha"]);
  });

  test("replaces the table, and comes back to it", async () => {
    await showCards();
    expect(screen.queryByRole("table")).toBeNull();
    expect(cards()).toEqual(["Alpha", "Beta", "Gamma"]);
    fireEvent.click(button("Afficher en table"));
    expect(titles()).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  test("one section per saga, by volume, then the others; a section folds", async () => {
    await showCards();
    await groupBy("Aucun", /^Saga 1/);
    expect(cards()).toEqual(["Gamma", "Alpha", "Beta"]);
    const saga = within(screen.getByRole("region", { name: /^Tides/ }));
    expect(saga.getAllByRole("article")).toHaveLength(2);
    fireEvent.click(button(/^Tides 2 œuvres/));
    expect(cards()).toEqual(["Beta"]);
    fireEvent.click(button(/^Hors saga/));
    expect(screen.queryAllByRole("article")).toHaveLength(0);
    await waitFor(async () => expect((await libraryView.getValue()).groupBy).toBe("saga"));
  });

  test("the filters are folded, open one by one, and tell their choice once folded", async () => {
    await showCards();
    expect(screen.queryByRole("button", { name: "Beta" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Roman 1" })).toBeNull();
    fireEvent.click(button("Tags"));
    fireEvent.click(button("Roman 1"));
    expect(cards()).toEqual(["Beta"]);
    fireEvent.click(button("Tags Roman"));
    expect(screen.queryByRole("button", { name: /inclus/ })).toBeNull();
    fireEvent.click(button("Effacer le filtre Tags"));
    expect(cards()).toHaveLength(3);
    fireEvent.click(button("Tout déplier"));
    expect(screen.getByRole("group", { name: "Répartition des notes" })).toBeTruthy();
    fireEvent.click(button("Tout replier"));
    expect(screen.queryByRole("group", { name: "Répartition des notes" })).toBeNull();
  });

  test("the slider changes the cards in a row: bigger to the right", async () => {
    await showCards();
    const slider = screen.getByRole("slider", { name: "Taille des fiches" });
    expect(slider.getAttribute("aria-valuetext")).toBe("3 par ligne");
    fireEvent.change(slider, { target: { value: "6" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("2 par ligne");
    await waitFor(async () => expect((await libraryView.getValue()).columns).toBe(2));
  });

  test("opens the details of a card, and changes the saga of the work", async () => {
    await showCards();
    fireEvent.click(button("Beta"));
    const field = screen.getByLabelText("Saga");
    fireEvent.change(field, { target: { value: "Tides" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(commands()).toMatchObject([
        { type: "setSaga", id: "b", title: "Tides", volume: null },
      ]),
    );
    expect(screen.queryByLabelText("Tome")).toBeNull();
    fireEvent.click(button("Alpha"));
    const volume = screen.getByLabelText<HTMLInputElement>("Tome");
    expect(volume.value).toBe("2");
    fireEvent.change(volume, { target: { value: "1,5" } });
    fireEvent.blur(volume);
    await waitFor(() =>
      expect(commands()[1]).toMatchObject({
        type: "setSaga",
        id: "a",
        title: "Tides",
        volume: 1.5,
      }),
    );
  });
});
