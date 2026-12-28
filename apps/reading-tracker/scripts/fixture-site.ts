/**
 * Fake reading sites for manual and automatic tests (never deployed, invented works).
 *
 *   bun apps/reading-tracker/scripts/fixture-site.ts [first port]
 *
 * - http://127.0.0.1:4331  "Scans": manga reader. Unpredictable chapter addresses, inner scroller,
 *   "Next chapter" is a button without a link (single-page app), lists at /user?tab=followed,
 *   books with their authors and shelves at /shelf.
 * - http://127.0.0.2:4332  "Romans": novels, plain pages with links.
 * - http://127.0.0.3:4333  the "Scans" site at a new address.
 */

interface FixtureWork {
  id: string;
  slug: string;
  title: string;
  alt: string[];
  total: number;
  complete: boolean;
  genres?: string[];
  authors?: string[];
  anilist?: string;
}

const WORKS: FixtureWork[] = [
  {
    id: "a1b2",
    slug: "iron-mist",
    title: "Iron Mist",
    alt: ["Brume de fer", "鉄の霧"],
    total: 12,
    complete: true,
    anilist: "900001",
    genres: ["Steampunk", "Sci-Fi", "Drama"],
    authors: ["Mara Voss", "Tomo Ishida"],
  },
  {
    id: "c3d4",
    slug: "the-lantern-keepers-son",
    title: "The Lantern Keeper’s Son",
    alt: ["Le Fils du gardien de phare"],
    total: 40,
    complete: false,
    genres: ["Mystery", "Drama", "Slice of Life"],
    authors: ["Élise Marchand"],
  },
  {
    id: "e5f6",
    slug: "kitsune-404",
    title: "Kitsune 404",
    alt: [],
    total: 108,
    complete: false,
    anilist: "900003",
    genres: ["Mystery", "Supernatural"],
  },
];
const NOVELS: FixtureWork[] = [
  {
    id: "1",
    slug: "brume-de-fer",
    title: "Brume de fer",
    alt: [],
    total: 12,
    complete: false,
  },
  {
    id: "2",
    slug: "le-mascaret",
    title: "Le Mascaret",
    alt: [],
    total: 31,
    complete: true,
  },
  {
    id: "3",
    slug: "the-lantern-keepers-son",
    title: "The Lantern Keeper’s Son",
    alt: [],
    total: 20,
    complete: false,
  },
];

const html = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{margin:0;font:16px/1.6 system-ui;background:#fff;color:#111}header{padding:12px 20px;background:#223;color:#fff}header a{color:#fff;margin-right:16px}
article{max-width:680px;margin:auto;padding:20px}.reader{height:calc(100vh - 110px);overflow-y:auto}.reader img{display:block;margin:auto;width:100%;max-width:600px;background:#eee}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;padding:20px}.bar{display:flex;gap:12px;padding:8px 20px}</style></head><body>${body}</body></html>`,
    {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    },
  );

const svg = (label: string, width: number, height: number, hue: number) =>
  new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="hsl(${hue} 40% 40%)"/><text x="50%" y="50%" fill="#fff" font-size="32" text-anchor="middle">${label}</text></svg>`,
    { headers: { "content-type": "image/svg+xml", "cache-control": "max-age=60" } },
  );

/** Like real sites: the id in the address says nothing about the next chapter. */
const chapterId = (work: FixtureWork, n: number) =>
  (Bun.hash.crc32(`${work.id}-${n}`) % 9_000_000) + 1_000_000;
const scanPath = (work: FixtureWork, n?: number) =>
  `/title/${work.id}-${work.slug}${n === undefined ? "" : `/${chapterId(work, n)}-chapter-${n}`}`;

const scanHeader =
  '<header><a href="/">Scans</a><a href="/news/server-update-2026">News</a><a href="/user?tab=followed">Followed</a></header>';
const PAGES = 6;

const reader = (work: FixtureWork, n: number) =>
  html(
    `${work.title} - Chapter ${n} - Scans`,
    `${scanHeader}<div class="bar"><a href="${scanPath(work)}">${work.title}</a><span id="label">Chapter ${n}</span>
<button id="prev" type="button">Previous chapter</button><button id="next" type="button">Next chapter</button></div>
<main class="reader" id="reader"></main>
<script>
const work=${JSON.stringify({ title: work.title, paths: Object.fromEntries(Array.from({ length: work.total }, (_, i) => [i + 1, scanPath(work, i + 1)])) })};let n=${n};
const draw=()=>{document.title=work.title+" - Chapter "+n+" - Scans";label.textContent="Chapter "+n;reader.scrollTop=0;
reader.innerHTML=Array.from({length:${PAGES}},(_,i)=>'<img alt="Page '+(i+1)+'" src="/page/'+n+'/'+(i+1)+'.svg" width="600" height="900">').join("")+'<section style="height:500px;padding:20px">Comments</section>'};
const go=(d)=>{if(!work.paths[n+d])return;n+=d;history.pushState(null,"",work.paths[n]);draw()};
next.onclick=()=>go(1);prev.onclick=()=>go(-1);onpopstate=()=>location.reload();draw();
</script>`,
  );

const scanWork = (work: FixtureWork) =>
  html(
    `${work.title} - Scans`,
    `${scanHeader}<article><img src="/cover/${work.id}.svg" alt="${work.title}" width="220" height="330"><h1>${work.title}</h1>
<p class="alt-titles">${work.alt.join(" / ")}</p><p>Status: ${work.complete ? "Completed" : "Releasing"}</p>
<div><span>Author(s):</span> ${(work.authors ?? ["Unknown"]).map((name) => `<a href="/author/${encodeURIComponent(name)}">${name}</a>`).join(", ")}</div>
<div><span>Genres:</span> ${(work.genres ?? []).map((name) => `<a href="/genre/${name.toLowerCase().replaceAll(" ", "-")}">${name}</a>`).join(", ")}</div>
${work.anilist ? `<a href="https://anilist.co/manga/${work.anilist}">AniList</a>` : ""}
<h2>Chapters</h2><ul>${Array.from({ length: work.total }, (_, i) => work.total - i)
      .map((n) => `<li><a href="${scanPath(work, n)}">Chapter ${n}</a></li>`)
      .join("")}</ul></article>
<script type="application/json">${JSON.stringify({ status: work.complete ? "completed" : "releasing", latestChapter: work.total, finalChapter: work.complete ? work.total : 0 })}</script>`,
  );

const LISTS = [
  { name: "Reading", works: [[0, 7] as const, [1, 12] as const] },
  { name: "Completed", works: [[2, 108] as const] },
];
const followed = (origin: string) =>
  html(
    "Followed titles - Scans",
    `${scanHeader}<h1 style="padding:0 20px">Followed titles</h1><div role="tablist" class="bar">${LISTS.map((list, i) => `<button role="tab" type="button" aria-selected="${i === 0}" data-i="${i}">${list.name}</button>`).join("")}</div><div class="cards" id="cards"></div>
<script>const lists=${JSON.stringify(
      LISTS.map((list) =>
        list.works.flatMap(([index, read]) => {
          const work = WORKS[index];
          return work
            ? [
                {
                  t: work.title,
                  u: scanPath(work),
                  c: `${origin}/cover/${work.id}.svg`,
                  p: `Ch. ${read} / ${work.total}`,
                },
              ]
            : [];
        }),
      ),
    )};
const draw=(i)=>{cards.innerHTML=lists[i].map(w=>'<div class="card"><a href="'+w.u+'"><img alt="" width="150" height="220" src="'+w.c+'"></a><a class="title" href="'+w.u+'">'+w.t+'</a><span>'+w.p+'</span></div>').join("");document.querySelectorAll("[role=tab]").forEach((b,j)=>b.setAttribute("aria-selected",j==i))};
document.querySelectorAll("[role=tab]").forEach((b)=>b.onclick=()=>draw(+b.dataset.i));draw(0)</script>`,
  );

/** The way book sites show a library: a table, "Last, First" and one shelf per book. */
const SHELF = [
  ["paper-harbour", "Paper Harbour", "Voss, Mara", "read"],
  ["salt-and-ash", "Salt and Ash", "Ishida, Tomo", "currently-reading"],
  ["the-quiet-mill", "The Quiet Mill", "Marchand, Élise", "to-read"],
] as const;
const shelf = () =>
  html(
    "My books - Scans",
    `${scanHeader}<h1>My books</h1><table><thead><tr><th>title</th><th>author</th><th>shelves</th></tr></thead><tbody>${SHELF.map(([slug, title, author, name]) => `<tr><td class="field title"><label>title</label> <a href="/manga/${slug}">${title}</a></td><td class="field author"><label>author</label> <a href="/author/show/${slug}">${author}</a></td><td class="field shelves"><label>shelves</label> <a href="/shelf?name=${name}">${name}</a></td></tr>`).join("")}</tbody></table>`,
  );

/** Reader that adds the next chapter under the current one, and changes the address meanwhile. */
const ENDLESS_LAST = 6;
const endless = (n: number) =>
  html(
    `Endless Tide - Chapter ${n} - Scans`,
    `${scanHeader}<main id="strip"></main>
<script>let last=${n},now=${n};
const add=(c)=>{const d=document.createElement("div");d.dataset.c=c;d.innerHTML=[1,2,3].map(i=>'<img alt="Page '+i+'" src="/page/'+c+'/'+i+'.svg" width="600" height="900" style="display:block;margin:auto">').join("");strip.append(d)};
add(last);
addEventListener("scroll",()=>{if(last<${ENDLESS_LAST}&&innerHeight+scrollY>strip.offsetHeight-900)add(++last);
const seen=[...strip.children].filter(d=>d.getBoundingClientRect().top<innerHeight/2).at(-1);
if(seen&&+seen.dataset.c!==now){now=+seen.dataset.c;history.replaceState(null,"","/manga/endless-tide/"+now);document.title="Endless Tide - Chapter "+now+" - Scans"}});
</script>`,
  );

/** Addresses that the site does not serve any more. */
const removed = new Set<string>();

function scans(request: Request): Response {
  const url = new URL(request.url);
  const page = /^\/page\/(\d+)\/(\d+)\.svg$/.exec(url.pathname);
  if (page) {
    return svg(`Ch. ${page[1]} p. ${page[2]}`, 600, 900, Number(page[2]) * 40);
  }
  const cover = /^\/cover\/(\w+)\.svg$/.exec(url.pathname);
  if (cover) {
    return svg(cover[1] ?? "", 220, 330, 200);
  }
  if (url.pathname === "/user") {
    return followed(url.origin);
  }
  if (url.pathname === "/shelf") {
    return shelf();
  }
  if (url.pathname.startsWith("/news/")) {
    return html(
      "Server update 2026 - Scans",
      `${scanHeader}<article><h1>Server update 2026</h1><p>${"All servers were updated tonight. ".repeat(40)}</p></article>`,
    );
  }
  const strip = /^\/manga\/endless-tide\/(\d+)$/.exec(url.pathname);
  if (strip) {
    return endless(Number(strip[1]));
  }
  const work = WORKS.find((item) => url.pathname.startsWith(scanPath(item)));
  if (work) {
    const n = Number(/-chapter-(\d+)$/.exec(url.pathname)?.[1]);
    if (!Number.isFinite(n)) {
      return scanWork(work);
    }
    return n >= 1 && n <= work.total && !removed.has(url.href) && url.pathname === scanPath(work, n)
      ? reader(work, n)
      : html("Not found - Scans", `${scanHeader}<article><h1>404 Not found</h1></article>`, 404);
  }
  return html(
    "Scans - Read manga online",
    `${scanHeader}<div class="cards">${WORKS.map((item) => `<div class="card"><a href="${scanPath(item)}">${item.title}</a></div>`).join("")}</div>`,
  );
}

const PARAGRAPH =
  "La brume montait du port et personne ne parlait. On entendait seulement les chaînes, le bois, et plus loin la cloche du phare que quelqu’un avait oublié d’arrêter. ";

function novels(request: Request): Response {
  const { pathname } = new URL(request.url);
  const work = NOVELS.find((item) => pathname.startsWith(`/roman/${item.slug}`));
  if (!work) {
    return html(
      "Romans en ligne",
      `<article><h1>Romans en ligne</h1>${NOVELS.map((item) => `<p><a href="/roman/${item.slug}">${item.title}</a></p>`).join("")}</article>`,
    );
  }
  const base = `/roman/${work.slug}`;
  const n = Number(/\/chapitre-(\d+)$/.exec(pathname)?.[1]);
  if (!Number.isFinite(n)) {
    return html(
      `${work.title} | Romans`,
      `<article><h1>${work.title}</h1><p>Statut : ${work.complete ? "Terminé" : "En cours"}</p><ol>${Array.from({ length: work.total }, (_, i) => `<li><a href="${base}/chapitre-${i + 1}">Chapitre ${i + 1}</a></li>`).join("")}</ol></article>`,
    );
  }
  if (n < 1 || n > work.total) {
    return html("Page introuvable", "<article><h1>Page introuvable</h1></article>", 404);
  }
  const link = (to: number, label: string, rel: string) =>
    to >= 1 && to <= work.total ? `<a rel="${rel}" href="${base}/chapitre-${to}">${label}</a>` : "";
  return html(
    `${work.title} - Chapitre ${n} | Romans`,
    `<article><nav><a href="${base}">${work.title}</a></nav><h1>Chapitre ${n}</h1><div class="texte">${`<p>${PARAGRAPH.repeat(3)}</p>`.repeat(14)}</div>
<nav>${link(n - 1, "Chapitre précédent", "prev")} ${link(n + 1, "Chapitre suivant", "next")}</nav><section style="height:600px">Commentaires</section></article>`,
  );
}

export function startFixtures(firstPort = 0) {
  // One host each: the permissions of the browsers ignore the port.
  const serve = (offset: number, fetch: (request: Request) => Response) =>
    Bun.serve({
      hostname: `127.0.0.${offset + 1}`,
      port: firstPort === 0 ? 0 : firstPort + offset,
      fetch,
    });
  const servers = [serve(0, scans), serve(1, novels), serve(2, scans)] as const;
  const [scan, novel, moved] = servers.map((server) => `http://${server.hostname}:${server.port}`);
  return {
    scan: scan ?? "",
    novel: novel ?? "",
    moved: moved ?? "",
    /** Address of a chapter (or of the work) on the manga site. */
    scanUrl: (slug: string, n?: number) => {
      const work = WORKS.find((item) => item.slug === slug);
      return work ? scan + scanPath(work, n) : "";
    },
    scanPath: (slug: string, n?: number) => {
      const work = WORKS.find((item) => item.slug === slug);
      return work ? scanPath(work, n) : "";
    },
    /** The page answers "not found" from now on. */
    remove: (url: string) => removed.add(url),
    stop: () => Promise.all(servers.map((server) => server.stop(true))),
  };
}

if (import.meta.main) {
  const sites = startFixtures(Number(process.argv[2] ?? 4331));
  console.info(
    `Manga site      ${sites.scan}\nNovel site      ${sites.novel}\nManga (moved)   ${sites.moved}`,
  );
}
