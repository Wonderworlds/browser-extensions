import { hostOf } from "@/entrypoints/toast/facts";
import { type Site, webUrl } from "@/lib/model";

export type AddressError = "invalid" | "known";
export type ParsedAddress =
  | { ok: true; origin: string }
  | { ok: false; error: AddressError; host: string };

/** Origin of an address typed by the user: "comix.li/title/x" -> "https://comix.li". */
export function parseAddress(text: string, sites: readonly Site[]): ParsedAddress {
  const typed = text.trim();
  const invalid: ParsedAddress = { ok: false, error: "invalid", host: "" };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return invalid;
  }
  const named = url.hostname.includes(".") || url.hostname === "localhost";
  if (!named || !webUrl.safeParse(url.origin).success) {
    return invalid;
  }
  return sites.some((site) => site.origins.includes(url.origin))
    ? { ok: false, error: "known", host: url.host }
    : { ok: true, origin: url.origin };
}

/** The last address is the current one. */
export const currentOrigin = (site: Site): string => site.origins.at(-1) ?? "";
export const currentHost = (site: Site): string => hostOf(currentOrigin(site));
