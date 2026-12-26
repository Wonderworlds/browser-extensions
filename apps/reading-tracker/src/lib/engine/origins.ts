import { type Site, webUrl } from "../model";

/** Pages of the stores: browsers forbid extensions to run there. */
const FORBIDDEN = [
  /^https:\/\/chromewebstore\.google\.com\//,
  /^https:\/\/chrome\.google\.com\/webstore/,
  /^https:\/\/microsoftedge\.microsoft\.com\/addons/,
  /^https:\/\/addons\.mozilla\.org\//,
];

export function originOf(url: string | undefined): string | null {
  try {
    const { origin, protocol } = new URL(url ?? "");
    return protocol === "http:" || protocol === "https:" ? origin : null;
  } catch {
    return null;
  }
}

/** Match pattern of an origin. A pattern has no port: always compare the exact origin afterwards. */
export function originPattern(origin: string): string {
  const { protocol, hostname } = new URL(origin);
  return `${protocol}//${hostname}/*`;
}

/** "https://www.a.test:81" -> "a.test:81". */
export const hostOf = (origin: string): string => new URL(origin).host.replace(/^www\./, "");

/** A content script can be injected in this address (once it is allowed). */
export function isScriptable(url: string | undefined): url is string {
  return (
    url !== undefined && originOf(url) !== null && !FORBIDDEN.some((pattern) => pattern.test(url))
  );
}

export const siteOfOrigin = (sites: readonly Site[], origin: string): Site | undefined =>
  sites.find((site) => site.origins.includes(origin));

export const isWebUrl = (url: string | undefined): url is string => webUrl.safeParse(url).success;
