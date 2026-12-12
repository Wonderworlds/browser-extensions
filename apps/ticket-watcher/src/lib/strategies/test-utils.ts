/** Parses an HTML string the way the content script parses a fetched page. */
export function html(source: string): Document {
  return new DOMParser().parseFromString(source, "text/html");
}
