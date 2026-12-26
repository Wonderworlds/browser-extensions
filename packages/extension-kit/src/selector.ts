/** Selectors for an element picked by the user: short, unique, and likely to survive reloads. */

const IDENT = /^[A-Za-z_][\w-]*$/;
/** Generated class names (css-1x2y3z, sc-abc123, jsx-123) change between builds. */
const GENERATED = /^(css|sc|jsx|emotion|styled)-|\d{3,}|[A-Z0-9]{6,}/;
export const MAX_SELECTOR = 300;

function unique(doc: Document, selector: string, element: Element): boolean {
  try {
    const found = doc.querySelectorAll(selector);
    return found.length === 1 && found[0] === element;
  } catch {
    return false;
  }
}

function candidates(element: Element): string[] {
  const tag = element.tagName.toLowerCase();
  const list: string[] = [];
  if (element.id && IDENT.test(element.id)) {
    list.push(`#${element.id}`);
  }
  for (const attribute of ["data-testid", "data-test", "data-qa", "name", "aria-label"]) {
    const value = element.getAttribute(attribute);
    if (value && value.length <= 80 && !value.includes('"')) {
      list.push(`${tag}[${attribute}="${value}"]`);
    }
  }
  const classes = [...element.classList].filter(
    (name) => IDENT.test(name) && !GENERATED.test(name),
  );
  if (classes.length > 0) {
    list.push(`${tag}.${classes.slice(0, 3).join(".")}`);
  }
  return list;
}

/** A selector that finds `element` again in a later copy of the same page. */
export function selectorFor(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName !== "BODY" && current.tagName !== "HTML") {
    if (current.id && /^[A-Za-z][\w-]*$/.test(current.id)) {
      parts.unshift(`#${current.id}`);
      break;
    }
    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const sameTag = [...parent.children].filter((child) => child.tagName === current?.tagName);
    const index = sameTag.indexOf(current) + 1;
    parts.unshift(sameTag.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
    current = parent;
  }
  return parts.join(" > ");
}

/** The shortest unique selector among stable candidates, else the structural path; null if too long. */
export function pickSelector(element: Element): string | null {
  const doc = element.ownerDocument;
  const own = candidates(element).find((selector) => unique(doc, selector, element));
  if (own) {
    return own;
  }
  const parent = element.parentElement;
  const anchor = parent
    ? candidates(parent).find((selector) => unique(doc, selector, parent))
    : undefined;
  if (anchor && parent) {
    const tag = element.tagName.toLowerCase();
    const same = [...parent.children].filter((child) => child.tagName === element.tagName);
    const scoped =
      same.length > 1
        ? `${anchor} > ${tag}:nth-of-type(${same.indexOf(element) + 1})`
        : `${anchor} > ${tag}`;
    if (unique(doc, scoped, element)) {
      return scoped;
    }
  }
  const path = selectorFor(element) || "body";
  return path.length <= MAX_SELECTOR && unique(doc, path, element) ? path : null;
}
