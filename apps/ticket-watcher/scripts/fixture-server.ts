/**
 * Local ticket page for manual tests of the extension (never deployed).
 *
 *   bun apps/ticket-watcher/scripts/fixture-server.ts [port]
 *
 * - http://localhost:4321/show        sold out, then on sale after `?after=` seconds (default 30)
 * - http://localhost:4321/spa         same, but rendered by JavaScript (fetch copy is empty)
 * - http://localhost:4321/challenge   looks like an anti-bot check for `?for=` seconds (default 40)
 * - http://localhost:4321/slots       slot calendar loading /slots.json: empty list, then 3 slots
 *                                     after `?after=` seconds (default 30), like a booking API
 * - http://localhost:4321/live        ticking clock, rotating ad and viewer count (noise); after
 *                                     `?after=` seconds (default 30) "Complet" becomes a button
 *                                     "Réserver" and "2 places disponibles" (fast refresh tests)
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
    "/live": (request) => {
      const onSale = elapsed() >= seconds(new URL(request.url), "after", 30);
      const ads = [
        "Promo voyage à Rome pour deux",
        "Abonnez-vous à la lettre d'information",
        "Location de voiture à prix réduit",
        "Offre spéciale hôtel et spectacle",
      ];
      const ad = ads[Math.floor(Math.random() * ads.length)];
      const viewers = 10 + Math.floor(Math.random() * 90);
      const time = new Date().toLocaleTimeString("fr-FR");
      const offer = onSale
        ? `<button>Réserver</button><p>2 places disponibles</p>`
        : `<p>Complet</p><p>0 place disponible</p>`;
      return page(
        "Concert live",
        `<header><span>Il est ${time}</span></header><h1>Concert test</h1>
<section id="offers">${offer}</section>
<aside><p>${ad}</p><p>${viewers} personnes regardent cette page</p></aside>`,
      );
    },
    "/slots": (request) => {
      const after = seconds(new URL(request.url), "after", 30);
      const day = (offset: number) =>
        new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
      return page(
        "Créneaux test",
        `<h1>Créneaux</h1><ul id="slots"></ul>
<script>
fetch("/slots.json?team_id=1&after=${after}&start=${day(0)}&end=${day(7)}", { headers: { accept: "application/json" } })
  .then((response) => response.json())
  .then((slots) => {
    document.getElementById("slots").textContent = slots.length ? slots.map((s) => s.start).join(", ") : "Aucun créneau";
  });
</script>`,
      );
    },
    "/slots.json": (request) => {
      const url = new URL(request.url);
      const open = elapsed() >= seconds(url, "after", 30);
      const from = Date.parse(url.searchParams.get("start") ?? "") || Date.now();
      const slot = (id: string, days: number, hour: number) => {
        const start = new Date(from + days * 86_400_000);
        start.setHours(hour, 0, 0, 0);
        const end = new Date(start.getTime() + 3_600_000);
        return {
          ids: `${id},x`,
          start: start.toISOString(),
          end: end.toISOString(),
          id,
          title: "Available",
        };
      };
      const body = open ? [slot("s1", 1, 11), slot("s2", 1, 14), slot("s3", 2, 15)] : [];
      return Response.json(body, { headers: { "cache-control": "no-store" } });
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

console.info(
  `Fixture pages on http://localhost:${server.port}/show, /spa, /challenge, /slots, /live`,
);
