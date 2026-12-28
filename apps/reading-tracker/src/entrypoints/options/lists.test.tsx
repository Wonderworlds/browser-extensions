import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { libraryItemOf, listsItem, MAIN_LIST } from "@/lib/lists";
import { EMPTY_LIBRARY, type Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { LibraryPage } from "./LibraryPage";
import { ListsSection } from "./ListsSection";
import { ListContext } from "./list-context";

/** Password "moon" is the right one. */
const reply = (type: string, data: unknown) => {
  const { password, current } = data as { password?: string; current?: string };
  if (type === "list.protect") {
    return current === undefined || current === "moon";
  }
  return { undo: "u", listId: "new", refused: password !== undefined && password !== "moon" };
};
let sent: [type: string, data: unknown][] = [];
let send: ReturnType<typeof spyOn>;
beforeEach(async () => {
  sent = [];
  send = spyOn(messaging, "sendMessage").mockImplementation(((type: string, data: unknown) => {
    sent.push([type, data]);
    return Promise.resolve(reply(type, data));
  }) as typeof messaging.sendMessage);
  await listsItem.setValue([
    { id: MAIN_LIST, name: null },
    { id: "evening", name: "Soirée" },
  ]);
});
afterEach(() => {
  cleanup();
  send.mockRestore();
});
const button = (name: string) => screen.getByRole("button", { name });

test("creates a list whose name is free", async () => {
  render(<ListsSection />);
  await screen.findByText("Soirée");
  fireEvent.click(button("Nouvelle liste"));
  fireEvent.click(button("Créer"));
  expect(screen.getByRole("alert").textContent).toBe("Donnez un nom à la liste.");
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "soirée" } });
  fireEvent.click(button("Créer"));
  expect(screen.getByRole("alert").textContent).toBe("Une liste porte déjà ce nom.");
  expect(sent).toEqual([]);
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: " Manga " } });
  fireEvent.click(button("Créer"));
  await waitFor(() => expect(sent).toEqual([["list.create", { name: "Manga" }]]));
});

test("removes a list only once confirmed, never the default one", async () => {
  await libraryItemOf("evening").setValue(EMPTY_LIBRARY);
  render(<ListsSection />);
  fireEvent.click(await screen.findByRole("button", { name: "Supprimer « Soirée »" }));
  expect(screen.queryByRole("button", { name: "Supprimer « Ma lecture »" })).toBeNull();
  expect(screen.getByText(/Cette suppression est définitive/)).toBeTruthy();
  expect(sent).toEqual([]);
  fireEvent.click(button("Supprimer"));
  await waitFor(() => expect(sent).toEqual([["list.remove", { listId: "evening" }]]));
});

test("moves the selected works, after telling what happens to the sites", async () => {
  const library: Library = {
    ...EMPTY_LIBRARY,
    works: {
      a: makeWork({ id: "a", title: "Alpha" }),
      b: makeWork({ id: "b", title: "Beta", sources: [makeSource({ siteId: "b" })] }),
    },
    sites: [makeSite(), makeSite({ id: "b", name: "b.test", origins: ["https://b.test"] })],
  };
  render(
    <ListContext value={MAIN_LIST}>
      <LibraryPage library={library} tab="all" managingTags={false} />
    </ListContext>,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Beta" }));
  const menu = await screen.findByRole("button", { name: "Déplacer vers" });
  fireEvent.keyDown(menu, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Soirée" }));
  await screen.findByText("Déplacer 1 œuvre vers « Soirée »");
  expect(screen.getByText(/^b.test quittera aussi « Ma lecture »/)).toBeTruthy();
  fireEvent.click(button("Déplacer"));
  await waitFor(() =>
    expect(sent).toEqual([["list.move", { from: MAIN_LIST, to: "evening", workIds: ["b"] }]]),
  );
});

test("protects a list, then changes or removes its password", async () => {
  render(<ListsSection />);
  fireEvent.click(await screen.findByRole("button", { name: "Protéger « Soirée »" }));
  expect(screen.queryByRole("button", { name: "Protéger « Ma lecture »" })).toBeNull();
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(button("Protéger"));
  expect(screen.getByRole("alert").textContent).toBe("Choisissez un mot de passe.");
  type("Nouveau mot de passe", "moon");
  type("Répéter le mot de passe", "moo");
  fireEvent.click(button("Protéger"));
  expect(screen.getByRole("alert").textContent).toBe("Les deux mots de passe sont différents.");
  type("Répéter le mot de passe", "moon");
  fireEvent.click(button("Protéger"));
  await waitFor(() =>
    expect(sent).toEqual([
      ["list.protect", { listId: "evening", password: "moon", forgotten: false }],
    ]),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  sent = [];
  const password = { salt: "s", hash: "h", iterations: 1 };
  await listsItem.setValue([
    { id: MAIN_LIST, name: null },
    { id: "evening", name: "Soirée", password },
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Mot de passe de « Soirée »" }));
  type("Mot de passe actuel", "sun");
  fireEvent.click(button("Enregistrer"));
  await screen.findByText("Mot de passe incorrect.");
  type("Mot de passe actuel", "moon");
  fireEvent.click(button("Enregistrer"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent.at(-1)).toEqual([
    "list.protect",
    { listId: "evening", password: null, current: "moon" },
  ]);
});
