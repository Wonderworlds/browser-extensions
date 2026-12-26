import { describe, expect, test } from "bun:test";
import { selectorFor } from "@repo/extension-kit/selector";
import { isEnabled, readableText } from "./dom";
import { fnacSpectaclesStrategy } from "./fnac-spectacles";
import { genericStrategy } from "./generic";
import { detectStrategy, resolveStrategy } from "./registry";
import { html } from "./test-utils";
import { ticketmasterStrategy } from "./ticketmaster";

describe("dom helpers", () => {
  test("readableText ignores scripts and styles", () => {
    const doc = html(
      `<body><p>Bonjour</p><script>var s = "Complet";</script><style>.a{}</style></body>`,
    );
    expect(readableText(doc)).toBe("Bonjour");
  });

  test("isEnabled", () => {
    const doc = html(`<body>
      <button id="a">A</button>
      <button id="b" disabled>B</button>
      <button id="c" aria-disabled="true">C</button>
      <button id="d" class="btn btn--sold-out">D</button>
      <fieldset disabled><button id="e">E</button></fieldset>
    </body>`);
    const state = (id: string) => {
      const element = doc.getElementById(id);
      return element ? isEnabled(element) : null;
    };
    expect([state("a"), state("b"), state("c"), state("d"), state("e")]).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  test("selectorFor finds the same element again", () => {
    const doc = html(
      `<body><ul><li><button>1</button></li><li><button>2</button></li></ul></body>`,
    );
    const second = doc.querySelectorAll("button")[1];
    if (!second) {
      throw new Error("fixture");
    }
    const selector = selectorFor(second);
    expect(doc.querySelector(selector)?.textContent).toBe("2");
  });

  test("selectorFor stops at an id", () => {
    const doc = html(`<body><div id="offers"><button>Réserver</button></div></body>`);
    const button = doc.querySelector("button");
    expect(button && selectorFor(button)).toBe("#offers > button");
  });
});

describe("generic strategy", () => {
  test("an enabled purchase button means available", () => {
    const doc = html(`<body><button>Réserver</button></body>`);
    const result = genericStrategy.detect(doc);
    expect(result.state).toBe("available");
    expect(result.reason).toBe("actionEnabled");
    expect(result.detail).toBe("Réserver");
    expect(result.selector).toBe("button");
  });

  test("sold-out text means unavailable", () => {
    const doc = html(`<body><h2>Concert</h2><p>Complet</p></body>`);
    expect(genericStrategy.detect(doc)).toMatchObject({
      state: "unavailable",
      reason: "soldOutText",
    });
  });

  test("a disabled purchase button means unavailable", () => {
    const doc = html(`<body><button disabled>Acheter</button></body>`);
    expect(genericStrategy.detect(doc)).toMatchObject({
      state: "unavailable",
      reason: "actionDisabled",
    });
  });

  test("an enabled button wins over sold-out text elsewhere", () => {
    const doc = html(`<body><p>Séance de 18h : complet</p><button>Réserver</button></body>`);
    expect(genericStrategy.detect(doc).state).toBe("available");
  });

  test("links are ignored: a menu link is no ticket", () => {
    const doc = html(`<body><a href="/carte">Acheter une carte cadeau</a></body>`);
    expect(genericStrategy.detect(doc)).toMatchObject({
      state: "unknown",
      reason: "noSignal",
    });
  });
});

describe("site strategies", () => {
  test("Ticketmaster: waiting list means unavailable", () => {
    const doc = html(`<body><button>Rejoindre la liste d'attente</button></body>`);
    expect(ticketmasterStrategy.detect(doc).state).toBe("unavailable");
  });

  test("Ticketmaster: 'Choisir mes places' means available", () => {
    const doc = html(
      `<body><div data-testid="buy-panel"><button>Choisir mes places</button></div></body>`,
    );
    expect(ticketmasterStrategy.detect(doc).state).toBe("available");
  });

  test("Fnac Spectacles: reservation link means available", () => {
    const doc = html(`<body><a href="/reservation/123" role="button">Réserver</a></body>`);
    expect(fnacSpectaclesStrategy.detect(doc).state).toBe("available");
  });

  test("Fnac Spectacles: 'Plus de places disponibles' means unavailable", () => {
    const doc = html(`<body><p>Plus de places disponibles</p></body>`);
    expect(fnacSpectaclesStrategy.detect(doc).state).toBe("unavailable");
  });
});

describe("registry", () => {
  test.each([
    ["https://www.ticketmaster.fr/fr/manifestation/x", "ticketmaster"],
    ["https://ticketmaster.com/event/1", "ticketmaster"],
    ["https://www.fnacspectacles.com/event/x", "fnac-spectacles"],
    ["https://www.example.com/show", "generic"],
    ["not a url", "generic"],
    ["https://ticketmaster.fr.evil.example/", "generic"],
  ] as const)("detectStrategy(%p) -> %p", (url, id) => {
    expect(detectStrategy(url).id).toBe(id);
  });

  test("an explicit choice wins over the URL", () => {
    expect(resolveStrategy("generic", "https://www.ticketmaster.fr/").id).toBe("generic");
    expect(resolveStrategy("auto", "https://www.ticketmaster.fr/").id).toBe("ticketmaster");
  });
});
