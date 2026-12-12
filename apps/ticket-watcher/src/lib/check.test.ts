import { describe, expect, test } from "bun:test";
import { type CheckEnv, runCheck } from "./check";
import { html } from "./strategies/test-utils";

const request = {
  url: "https://www.example.com/show",
  strategy: "generic" as const,
  spec: { source: "site" } as const,
  settleMs: 0,
};

function env(overrides: Partial<CheckEnv>): CheckEnv {
  let clock = 0;
  return {
    document: html("<body></body>"),
    location: { href: request.url },
    fetch: () => Promise.resolve(new Response("")),
    parseHtml: html,
    sleep: (ms) => {
      clock += ms;
      return Promise.resolve();
    },
    now: () => clock,
    ...overrides,
  };
}

describe("fetch source", () => {
  test("reads the fetched copy with the tab's cookies", async () => {
    let init: RequestInit | undefined;
    const result = await runCheck(
      { ...request, source: "fetch" },
      env({
        fetch: (_url, options) => {
          init = options;
          return Promise.resolve(new Response("<button>Réserver</button>", { status: 200 }));
        },
      }),
    );
    expect(init).toMatchObject({ credentials: "include", cache: "no-store" });
    expect(result).toMatchObject({ blocked: null, status: 200 });
    expect(result.availability.state).toBe("available");
  });

  test("recognises a challenge in the copy", async () => {
    const result = await runCheck(
      { ...request, source: "fetch" },
      env({
        fetch: () =>
          Promise.resolve(new Response("<title>Just a moment...</title>", { status: 403 })),
      }),
    );
    expect(result.blocked).toBe("challenge");
    expect(result.availability.state).toBe("unknown");
  });
});

describe("dom source", () => {
  test("waits for a single-page app to render", async () => {
    const document = html("<body><div id='app'></div></body>");
    let renders = 0;
    const result = await runCheck(
      { ...request, source: "dom", settleMs: 2000 },
      env({
        document,
        sleep: () => {
          renders += 1;
          if (renders === 2) {
            document.body.innerHTML = "<p>Complet</p>"; // test fixture, not page data
          }
          return Promise.resolve();
        },
      }),
    );
    expect(result.availability).toMatchObject({ state: "unavailable", reason: "soldOutText" });
    expect(renders).toBe(2);
  });

  test("gives up after settleMs", async () => {
    const result = await runCheck({ ...request, source: "dom", settleMs: 1000 }, env({}));
    expect(result.availability.state).toBe("unknown");
  });

  test("reports a waiting room from the tab URL", async () => {
    const result = await runCheck(
      { ...request, source: "dom" },
      env({ location: { href: "https://x.queue-it.net/?c=1" } }),
    );
    expect(result.blocked).toBe("queue");
  });
});
