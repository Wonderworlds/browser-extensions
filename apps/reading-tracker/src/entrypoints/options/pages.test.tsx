import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { browser } from "wxt/browser";
import { createBackup } from "@/lib/backup";
import type { Command } from "@/lib/commands";
import { EMPTY_LIBRARY, type Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { settings } from "@/lib/storage";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { DataSection } from "./DataSection";
import { LibraryPage } from "./LibraryPage";
import { SitesSection } from "./SitesSection";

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
const titles = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("a[title], span[title]")?.textContent);
const show = (managingTags = false) =>
  render(<LibraryPage library={library} managingTags={managingTags} />);

describe("library", () => {
  test("requires every chosen tag, and clears the filters", () => {
    show();
    expect(titles()).toEqual(["Alpha", "Beta", "Gamma"]);
    fireEvent.click(button("Roman 2"));
    expect(titles()).toEqual(["Alpha", "Beta"]);
    fireEvent.click(button("Soir 1"));
    expect(titles()).toEqual(["Alpha"]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("1 sur 3 œuvres");
    fireEvent.click(button("Effacer les filtres"));
    expect(titles()).toHaveLength(3);
  });

  test("adds a favorite, and shows only the favorites", async () => {
    show();
    fireEvent.click(button("Ajouter aux favoris : Beta"));
    await waitFor(() =>
      expect(commands()).toEqual([{ type: "editWork", id: "b", patch: { favorite: true } }]),
    );
    fireEvent.click(button("Favoris"));
    expect(button("Favoris").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Aucune œuvre ne correspond à ces filtres.")).toBeTruthy();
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

  test("tells the sorted column", () => {
    show();
    const head = () => screen.getByRole("columnheader", { name: "Œuvre" });
    expect(head().getAttribute("aria-sort")).toBe("none");
    fireEvent.click(button("Œuvre"));
    fireEvent.click(button("Œuvre"));
    expect(head().getAttribute("aria-sort")).toBe("descending");
    expect(titles()).toEqual(["Gamma", "Beta", "Alpha"]);
  });

  test("removes only the selected works that are displayed", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Tout sélectionner" }));
    fireEvent.click(button("Roman 2"));
    expect(screen.getByText("2 œuvres sélectionnées")).toBeTruthy();
    fireEvent.click(button("Retirer"));
    await waitFor(() => expect(commands()).toEqual([{ type: "removeWorks", ids: ["a", "b"] }]));
  });

  test("a partly checked tag is added to all the works", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Tout sélectionner" }));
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
    fireEvent.click(button("Modifier les tags de Beta"));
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

  test("ctrl+click resumes in a new tab; a work without address cannot be resumed", async () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "Alpha" }), { ctrlKey: true });
    await waitFor(() => expect(sent).toEqual([["nav.openWork", { workId: "a", newTab: true }]]));
    expect(screen.queryByRole("button", { name: "Reprendre Gamma" })).toBeNull();
  });

  test("renders a large library in steps", () => {
    const works = Object.fromEntries(
      Array.from({ length: 2000 }, (_, n) => [`w${n}`, makeWork({ id: `w${n}`, title: `W ${n}` })]),
    );
    render(<LibraryPage library={{ ...library, works }} managingTags={false} />);
    expect(screen.getAllByRole("row").length).toBeLessThan(200);
    expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("2001");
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
