import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { browser } from "wxt/browser";
import { EMPTY_LIBRARY, type Library } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { settings } from "@/lib/storage";
import { EMPTY_TAB, type TabState, type Toast } from "@/lib/tab-state";
import { makeAnalysis, makeSite, makeWork } from "@/lib/test-utils";
import { ToastView } from "./ToastView";

let sent: [type: string, data: unknown][] = [];
let send: ReturnType<typeof spyOn>;
let siteTags: string[] = [];

beforeEach(() => {
  sent = [];
  siteTags = [];
  send = spyOn(messaging, "sendMessage").mockImplementation(((type: string, data: unknown) => {
    if (type === "page.tags") {
      return Promise.resolve(siteTags); // Only a reading, asked when the toast appears.
    }
    sent.push([type, data]);
    return Promise.resolve(type === "library.undo" || type === "page.pick" ? true : undefined);
  }) as typeof messaging.sendMessage);
});
afterEach(() => {
  cleanup();
  send.mockRestore();
});

const work = makeWork({ id: "w", title: "Brume de fer", readThrough: 7, total: 12 });
const library = {
  ...EMPTY_LIBRARY,
  tags: [{ value: "sf", label: "SF" }],
  works: { w: work, x: makeWork({ id: "x" }) },
};
const button = (name: string) => screen.getByRole("button", { name });

function show(toast: Toast, state: Partial<TabState> = {}, shown: Library = library) {
  const full = { ...EMPTY_TAB, url: "https://a.test/w/8", analysis: makeAnalysis(), ...state };
  const view = (next: TabState) => <ToastView toast={toast} state={next} library={shown} />;
  const { rerender } = render(view(full));
  return (more: Partial<TabState>) => rerender(view({ ...full, ...more }));
}

describe("sites", () => {
  const toast: Toast = { kind: "askSite", origin: "http://127.0.0.1:4321" };

  test("asks the browser in the click, then follows the site", async () => {
    const request = spyOn(browser.permissions, "request").mockImplementation(
      (async () => true) as never,
    );
    show(toast);
    fireEvent.click(button("Ajouter"));
    // Synchronous: later, the browser would refuse to show its prompt.
    expect(request).toHaveBeenCalledWith({ origins: ["http://127.0.0.1/*"] });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual([
      "site.granted",
      { origin: toast.origin, granted: true, typeId: null },
    ]);
    request.mockRestore();
  });

  test("offers a default type for the site, kept when the permission is asked again", async () => {
    const request = spyOn(browser.permissions, "request").mockImplementation(
      (async () => false) as never,
    );
    show(toast);
    const type = within(screen.getByRole("region", { name: "Type par défaut" }));
    expect(type.getByText("facultatif")).toBeTruthy();
    expect(type.queryByRole("button", { pressed: true })).toBeNull();
    fireEvent.click(type.getByRole("button", { name: "Novel" }));
    fireEvent.click(button("Ajouter"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.[1]).toMatchObject({ granted: false, typeId: "novel" });
    cleanup();
    show({ kind: "siteDenied", origin: toast.origin, typeId: "novel" });
    fireEvent.click(button("Réessayer"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.[1]).toMatchObject({ typeId: "novel" });
    request.mockRestore();
  });

  test("goes through the permission window when the frame has no permission API", async () => {
    const { permissions } = browser;
    Object.assign(browser, { permissions: undefined });
    try {
      show(toast);
      fireEvent.click(button("Ajouter"));
      await waitFor(() =>
        expect(sent).toEqual([["site.askPermission", { origin: toast.origin, typeId: null }]]),
      );
    } finally {
      Object.assign(browser, { permissions });
    }
  });
});

describe("newWork", () => {
  test("follows with the previous chapters read", async () => {
    show({ kind: "newWork" }, { analysis: makeAnalysis({ total: 140, chapter: 12 }) });
    expect(screen.getByRole("dialog").textContent).toContain("Vous êtes au chapitre 12 sur 140.");
    expect(screen.getByRole("checkbox", { name: "Marquer les chapitres 1 à 11 comme lus" }));
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual([
      "work.follow",
      {
        title: "Work",
        chapter: 12,
        total: 140,
        cover: null,
        previousRead: true,
        tags: [],
        typeId: null,
      },
    ]);
  });

  test("offers the type of the site, and another one for this work", async () => {
    const sites = [makeSite({ typeId: "webtoon" })];
    show({ kind: "newWork" }, { siteId: "site" }, { ...library, sites });
    const type = within(screen.getByRole("region", { name: "Type" }));
    expect(type.getByRole("button", { pressed: true }).textContent).toBe("Webtoon");
    expect(type.getByText("par défaut sur ce site")).toBeTruthy();
    fireEvent.click(type.getByRole("button", { name: "Novel" }));
    expect(type.getByText("pour cette œuvre seulement")).toBeTruthy();
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.[1]).toMatchObject({ typeId: "novel" });
  });

  test("offers the tags of the site: the known ones are kept, the new ones are chosen", async () => {
    siteTags = ["Steampunk", "Sci-Fi", "Drama"];
    show({ kind: "newWork" });
    const known = await screen.findByRole("button", { name: "SF" });
    expect(known.getAttribute("aria-pressed")).toBe("true");
    expect(button("Drama").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button("Steampunk"));
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.[1]).toMatchObject({ tags: ["SF", "Steampunk"] });
  });

  test("fills the form with the element targeted in the page, and keeps it for the site", async () => {
    const update = show({ kind: "newWork" });
    fireEvent.click(button("Modifier"));
    fireEvent.click(button("Montrer le titre dans la page"));
    expect(sent.at(0)).toEqual(["page.pick", { target: "title" }]);
    update({
      picked: {
        target: "title",
        selector: "h2",
        text: "Le Titre",
        image: null,
        number: null,
        at: 3,
      },
    });
    expect(screen.getByLabelText("Œuvre")).toHaveProperty("value", "Le Titre");
    await waitFor(() => expect(button("Suivre")).toHaveProperty("disabled", false));
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent.map(([type]) => type)).toContain("work.follow"));
    expect(sent.map(([type]) => type)).toEqual(["page.pick", "page.savePick", "work.follow"]);
  });

  test("refuses a wrong number without sending anything", () => {
    show({ kind: "newWork" });
    fireEvent.click(button("Modifier"));
    fireEvent.change(screen.getByLabelText("Chapitre"), { target: { value: "abc" } });
    fireEvent.click(button("Suivre"));
    expect(screen.getByRole("alert").textContent).toContain("Saisissez un nombre");
    expect(sent).toEqual([]);
  });
});

test("noZone saves the targeted area; the background then shows what comes next", async () => {
  const update = show({ kind: "noZone", siteId: "site" });
  update({
    picked: { target: "zone", selector: "#r", text: "", image: null, number: null, at: 9 },
  });
  await waitFor(() => expect(sent).toEqual([["page.savePick", {}]]));
});

test("numbering sends the matching chapter of the site", async () => {
  show({ kind: "numbering", workId: "w" }, { analysis: makeAnalysis({ total: 48 }) });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "28" } });
  fireEvent.click(button("Enregistrer"));
  await waitFor(() => expect(sent).toEqual([["work.link", { workId: "w", sameAs: 28 }]]));
});

test("severalWorks can create a new work", async () => {
  show({ kind: "severalWorks", workIds: ["w", "x"] });
  fireEvent.click(screen.getByRole("radio", { name: /Une nouvelle œuvre/ }));
  fireEvent.click(button("Continuer"));
  await waitFor(() => expect(sent).toEqual([["work.separate", {}]]));
});

test("jump names the skipped chapters", () => {
  show({ kind: "jump", workId: "w", lastRead: 7, chapter: 20 });
  expect(button("Marquer 8 à 19 comme lus")).toBeTruthy();
  expect(button("Aller au 8")).toBeTruthy();
});

test("a chapter already read offers to read again or to go back", async () => {
  show({ kind: "jump", workId: "w", lastRead: 7, chapter: 3 });
  expect(screen.getByText(/Dernier lu : chapitre 7.*Max lu : 7, toujours conservé/)).toBeTruthy();
  expect(button("Revenir au 8")).toBeTruthy();
  fireEvent.click(button("Relire à partir du 3"));
  await waitFor(() => expect(sent).toEqual([["reading.jump", { choice: "update" }]]));
});

test("a message is a status with an undo, a question a dialog", async () => {
  show({ kind: "added", workId: "w", undo: "u1" }, { chapter: 8 });
  expect(screen.getByRole("status").textContent).toContain("Chapitre 8 en cours, 7 chapitres lus.");
  fireEvent.click(button("Annuler"));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent).toEqual([
    ["library.undo", { undo: "u1" }],
    ["toast.show", { toast: null }],
  ]);
});

test("newWork ignores an area targeted before for the site", () => {
  const picked = {
    target: "zone",
    selector: "#r",
    text: "",
    image: null,
    number: null,
    at: 9,
  } as const;
  show({ kind: "newWork" }, { picked });
  expect(button("Modifier")).toBeTruthy();
});

test("autoLinked: separating is one message, which also undoes the link", async () => {
  show({ kind: "autoLinked", workId: "w", undo: "u" });
  fireEvent.click(button("Séparer"));
  await waitFor(() => expect(sent).toEqual([["work.separate", {}]]));
});

describe("rating a work", () => {
  const finished: Toast = { kind: "finished", workId: "w", undo: "u", rate: true };
  const field = () => screen.getByLabelText<HTMLTextAreaElement>(/Commentaire/);

  test("nothing has to be answered", async () => {
    show(finished);
    expect(button("Enregistrer").hasAttribute("disabled")).toBe(true);
    fireEvent.click(button("Pas maintenant"));
    await waitFor(() => expect(sent).toEqual([["toast.show", { toast: null }]]));
  });

  test("saves only what was given", async () => {
    show({ kind: "caughtUp", workId: "w" });
    expect(screen.getByText("« Brume de fer » : les 12 chapitres parus sont lus.")).toBeTruthy();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "4.5" } });
    expect(screen.getByText("4,5 sur 5")).toBeTruthy();
    fireEvent.click(button("Enregistrer"));
    await screen.findByText("Note enregistrée");
    fireEvent.click(button("Modifier"));
    fireEvent.change(field(), { target: { value: "Lent au début" } });
    fireEvent.click(button("Enregistrer"));
    await screen.findByText("Commentaire enregistré");
    expect(sent).toEqual([
      ["library.run", { type: "editWork", id: "w", patch: { rating: 4.5 } }],
      ["library.run", { type: "editWork", id: "w", patch: { note: "Lent au début" } }],
    ]);
  });

  test("can be turned off, and the work reopened", async () => {
    show(finished);
    fireEvent.click(button("Ne plus proposer de noter"));
    await screen.findByText("C’est noté");
    expect((await settings.getValue()).askRating).toBe(false);
    fireEvent.click(button("Annuler"));
    fireEvent.click(await screen.findByRole("button", { name: "Pas encore terminée" }));
    await screen.findByText("Œuvre remise en cours");
    expect((await settings.getValue()).askRating).toBe(true);
    expect(sent).toEqual([["library.run", { type: "setState", ids: ["w"], state: "reading" }]]);
  });

  test("without the setting, the end of a work is only a message", () => {
    show({ ...finished, rate: false });
    expect(screen.getByRole("status").textContent).toContain("Œuvre terminée");
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

describe("sameWork", () => {
  const toast: Toast = { kind: "sameWork", workId: "w", reason: "title" };
  const known = { ...library, works: { w: { ...work, typeId: "manga" } } };
  const analysis = makeAnalysis({ title: "Brume de fer", chapter: 3, total: 60 });
  const checked = () => screen.getByRole("radio", { checked: true }).closest("label")?.textContent;

  test("another type: follows another version first", async () => {
    const sites = [makeSite({ typeId: "webtoon" })];
    show(toast, { siteId: "site", analysis }, { ...known, sites });
    expect(screen.getByText("Vous suivez déjà « Brume de fer » en Manga : chapitre 7 sur 12"));
    expect(checked()).toContain("En Webtoon, avec sa propre progression");
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.[0]).toBe("work.follow");
    expect(sent[0]?.[1]).toMatchObject({ typeId: "webtoon", versionOf: "w", chapter: 3 });
  });

  test("the type changes the first choice; the same version only adds the site", async () => {
    show(toast, { siteId: "site", analysis }, { ...known, sites: [makeSite()] });
    expect(checked()).toContain("La même version");
    fireEvent.click(screen.getByRole("radio", { name: /Une autre œuvre/ }));
    fireEvent.click(button("Novel"));
    expect(checked()).toContain("Une autre version");
    fireEvent.click(button("Manga"));
    fireEvent.click(screen.getByRole("radio", { name: /La même version/ }));
    fireEvent.click(button("Ajouter ce site"));
    await waitFor(() => expect(sent).toEqual([["work.link", { workId: "w" }]]));
  });

  test("another work is followed without a link", async () => {
    show(toast, { siteId: "site", analysis }, { ...known, sites: [makeSite()] });
    fireEvent.click(screen.getByRole("radio", { name: /Une autre œuvre/ }));
    fireEvent.click(button("Suivre"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.[1]).toMatchObject({ title: "Brume de fer", versionOf: undefined });
  });

  test("once followed, tells which version it is linked to", () => {
    const novel = makeWork({ id: "n", title: "Brume de fer", typeId: "novel", familyId: "f" });
    const works = { w: { ...work, typeId: "manga", familyId: "f" }, n: novel };
    show({ kind: "added", workId: "n", undo: "u" }, {}, { ...library, works });
    expect(screen.getByText("Brume de fer suivie en Novel")).toBeTruthy();
    expect(screen.getByText(/Associée à la version Manga/)).toBeTruthy();
  });
});
