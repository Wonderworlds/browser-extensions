/**
 * Local ticket page for manual tests of the extension (never deployed).
 *
 *   bun apps/ticket-watcher/scripts/fixture-server.ts [port]
 *
 * - http://localhost:4321/show        sold out, then on sale after `?after=` seconds (default 30)
 * - http://localhost:4321/spa         same, but rendered by JavaScript (fetch copy is empty)
 * - http://localhost:4321/challenge   looks like an anti-bot check for `?for=` seconds (default 40)
 * - POST /reset                       restarts the timers
 */
const port = Number(process.argv[2] ?? 4321);
let startedAt = Date.now();

const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

const seconds = (url: URL, name: string, fallback: number) => {
  const value = Number(url.searchParams.get(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const elapsed = () => (Date.now() - startedAt) / 1000;

const server = Bun.serve({
  port,
  routes: {
    "/reset": {
      POST: () => {
        startedAt = Date.now();
        return new Response("ok");
      },
    },
    "/show": (request) => {
      const onSale = elapsed() >= seconds(new URL(request.url), "after", 30);
      return page(
        "Concert test",
        onSale
          ? `<h1>Concert test</h1><div id="offers"><button>Réserver</button></div>`
          : `<h1>Concert test</h1><p>Complet</p><button disabled>Réserver</button>`,
      );
    },
    "/spa": (request) => {
      const after = seconds(new URL(request.url), "after", 30);
      const remaining = Math.max(0, after - elapsed());
      return page(
        "Concert SPA",
        `<div id="app"></div><script>
          setTimeout(() => {
            document.getElementById("app").innerHTML = ${remaining} > 0
              ? "<p>Complet</p>"
              : "<button>Réserver</button>";
          }, 800);
        </script>`,
      );
    },
    "/challenge": (request) => {
      const blockedFor = seconds(new URL(request.url), "for", 40);
      return elapsed() < blockedFor
        ? page("Just a moment...", `<div id="challenge-form">Vérification…</div>`)
        : page("Concert test", `<button>Réserver</button>`);
    },
  },
  fetch: () => new Response("Not found", { status: 404 }),
});

console.info(`Fixture pages on http://localhost:${server.port}/show, /spa, /challenge`);
