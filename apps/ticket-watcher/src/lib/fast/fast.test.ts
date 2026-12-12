import { describe, expect, test } from "bun:test";
import { html } from "../strategies/test-utils";
import { diffSnapshots } from "./diff";
import { CALIBRATION_RELOADS, learnNoise, NO_NOISE, type Noise } from "./noise";
import { isRelevant, scoreChange } from "./score";
import { normalize, numbersOf, type Snapshot, takeSnapshot } from "./snapshot";

const page = (body: string) => html(`<body>${body}</body>`);
function snap(body: string, zone: string | null = null): Snapshot {
  const snapshot = takeSnapshot(page(body), zone);
  if (!snapshot) {
    throw new Error("invalid zone");
  }
  return snapshot;
}
const relevance = (before: string, after: string, noise: Noise = NO_NOISE) =>
  scoreChange(diffSnapshots(snap(before), snap(after), noise));

const SHOW = (offer: string, clock: string) => `
  <header><span id="clock">${clock}</span></header>
  <h1>Concert</h1>
  <section id="offers">${offer}</section>
  <footer><p>Mentions légales et conditions générales de vente</p></footer>`;

describe("snapshot", () => {
  test("blocks per element, scripts left out, controls marked", () => {
    const { blocks } = snap(`<p>Bonjour <b>vous</b></p><script>x=1</script>
      <button disabled>Réserver</button><a href="/x">Voir</a><input type="submit" value="Payer">`);
    expect(blocks.map((block) => block.text)).toEqual([
      "Bonjour vous",
      "Réserver",
      "Voir",
      "Payer",
    ]);
    expect(blocks.map((block) => block.clickable)).toEqual([false, false, true, true]);
    expect(blocks[1]?.control).toBe(true);
  });

  test("a zone limits the snapshot; invalid CSS gives null", () => {
    expect(snap(SHOW("<p>Complet</p>", "10:00"), "#offers").blocks.map((b) => b.text)).toEqual([
      "Complet",
    ]);
    expect(takeSnapshot(page("<p>x</p>"), "[[")).toBeNull();
    expect(snap("<p>x</p>", "#none").blocks).toEqual([]);
  });

  test("normalize hides clocks, relative times and ids", () => {
    expect(normalize("Mis à jour à 14:03:21, il y a 3 min (id 9f8e7d6c5b4a)")).toBe(
      "mis à jour à #time, #ago (id #id)",
    );
    expect(numbersOf("Il reste 1 200 places sur 3 000")).toEqual([1200, 3000]);
  });
});

describe("relevance", () => {
  test("a clock that ticks is not a change", () => {
    const result = relevance(
      SHOW("<p>Complet</p>", "10:00:01"),
      SHOW("<p>Complet</p>", "10:00:07"),
    );
    expect(result.score).toBe(0);
  });

  test("sold out → purchase button is strong, and highlights the button", () => {
    const result = relevance(
      SHOW("<p>Complet</p>", "10:00"),
      SHOW("<button>Réserver</button>", "10:01"),
    );
    expect(result.score).toBeGreaterThanOrEqual(100);
    expect(result.reasons[0]).toMatchObject({ kind: "action", text: "Réserver" });
    expect(result.highlight).toContain("#offers");
    expect(isRelevant(result, "low")).toBe(true);
  });

  test("a disabled button becoming clickable is strong", () => {
    const result = relevance(
      SHOW("<button disabled>Réserver</button>", "1"),
      SHOW("<button>Réserver</button>", "1"),
    );
    expect(result.reasons[0]?.kind).toBe("action");
  });

  test("0 place → 3 places is medium", () => {
    const result = relevance(
      SHOW("<p>0 place disponible</p>", "1"),
      SHOW("<p>3 places disponibles</p>", "1"),
    );
    expect(result.reasons[0]).toMatchObject({ kind: "count", points: 50 });
    expect(isRelevant(result, "medium")).toBe(true);
    expect(isRelevant(result, "low")).toBe(false);
  });

  test("fewer places is not relevant", () => {
    expect(relevance(SHOW("<p>5 places</p>", "1"), SHOW("<p>3 places</p>", "1")).score).toBe(0);
  });

  test("“no slot” disappearing is strong", () => {
    const result = relevance(SHOW("<p>Aucun créneau disponible</p>", "1"), SHOW("", "1"));
    expect(result.reasons[0]?.kind).toBe("soldOutGone");
  });

  test("new plain text only counts at high sensitivity", () => {
    const result = relevance(
      SHOW("", "1"),
      SHOW("<p>Nouvelle date ajoutée au programme de la tournée</p>", "1"),
    );
    expect(isRelevant(result, "high")).toBe(true);
    expect(isRelevant(result, "medium")).toBe(false);
  });
});

describe("noise calibration", () => {
  const withAd = (ad: string, viewers: number, offer = "<p>Complet</p>") =>
    `${SHOW(offer, "1")}<aside id="ad"><p>${ad}</p></aside><p id="live">${viewers} personnes regardent cette page</p>`;

  test("blocks that change during calibration are ignored afterwards", () => {
    const baseline = snap(withAd("Promo voyage à Rome pour deux personnes", 12));
    let noise = NO_NOISE;
    const samples = [
      "Abonnez-vous à notre lettre d'information",
      "Gagnez des places pour le festival",
      "Location de voiture à prix réduit",
    ];
    for (const [index, ad] of samples.entries()) {
      noise = learnNoise(baseline, snap(withAd(ad, 13 + index)), noise);
    }
    expect(samples.length).toBe(CALIBRATION_RELOADS);
    // A 4th, never seen ad and another viewer count: still nothing relevant.
    const later = snap(withAd("Offre spéciale hôtel et spectacle ce week-end", 40));
    expect(scoreChange(diffSnapshots(baseline, later, noise)).score).toBe(0);
    // The real change is still seen.
    const sale = snap(withAd("Offre spéciale", 41, "<button>Réserver</button>"));
    expect(scoreChange(diffSnapshots(baseline, sale, noise)).reasons[0]?.kind).toBe("action");
  });
});
