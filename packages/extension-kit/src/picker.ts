import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { pickSelector } from "./selector";

/**
 * Element picker, like the browser inspector: hover highlights, click picks, ↑ selects the
 * parent, ↓ goes back, Enter picks, Escape cancels. Drawn in a shadow root above the page; the
 * page's own clicks are blocked while it is open, so nothing is triggered by picking.
 */

// The page's theme is unknown: the overlay uses its own fixed, high-contrast colors.
const STYLE = `
  :host { all: initial; }
  .box { position: fixed; pointer-events: none; z-index: 2147483647; border: 2px solid #2563eb;
    background: rgb(37 99 235 / 0.12); border-radius: 2px; transition: all 60ms ease-out; }
  .tag { position: fixed; pointer-events: none; z-index: 2147483647; max-width: 60vw;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 6px;
    border-radius: 4px; background: #1e3a8a; color: #fff; font: 12px/1.5 ui-monospace, monospace; }
  .bar { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
    padding: 8px 14px; border-radius: 8px; background: #111827; color: #f9fafb;
    font: 13px/1.4 system-ui, sans-serif; box-shadow: 0 4px 16px rgb(0 0 0 / 0.3); }
`;

const BLOCKED = [
  "click",
  "mousedown",
  "mouseup",
  "pointerdown",
  "pointerup",
  "dblclick",
  "contextmenu",
];
const DONE_MS = 2_500;

let active: (() => void) | null = null;

/** Returns a function that closes the picker without calling `onCancel`. */
export function startPicker(
  ctx: ContentScriptContext,
  texts: { hint: string; done: string },
  onPick: (selector: string, element: Element) => void,
  onCancel?: () => void,
): () => void {
  active?.(); // A picker already open: start over.
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = STYLE;
  const box = document.createElement("div");
  box.className = "box";
  const tag = document.createElement("div");
  tag.className = "tag";
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.textContent = texts.hint;
  root.append(style, box, tag, bar);
  document.documentElement.append(host);

  let current: Element | null = null;
  const children: Element[] = [];

  const draw = () => {
    if (!current) {
      box.style.display = tag.style.display = "none";
      return;
    }
    const rect = current.getBoundingClientRect();
    Object.assign(box.style, {
      display: "block",
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    tag.style.display = "block";
    tag.textContent = `${pickSelector(current) ?? current.tagName.toLowerCase()}  ${Math.round(rect.width)}×${Math.round(rect.height)}`;
    tag.style.top = `${Math.max(0, rect.top - 22)}px`;
    tag.style.left = `${Math.max(0, rect.left)}px`;
  };

  const select = (element: Element | null) => {
    current = element;
    draw();
  };

  const finish = () => {
    for (const type of BLOCKED) {
      window.removeEventListener(type, block, true);
    }
    window.removeEventListener("mousemove", move, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("scroll", draw, true);
    window.removeEventListener("resize", draw);
    active = null;
  };

  const close = () => {
    finish();
    host.remove();
  };

  const cancel = () => {
    close();
    onCancel?.();
  };

  const pick = () => {
    const element = current;
    const selector = element ? pickSelector(element) : null;
    if (!element || !selector) {
      return;
    }
    finish();
    box.style.borderColor = "#16a34a";
    bar.textContent = `${texts.done} ${selector}`;
    ctx.setTimeout(() => host.remove(), DONE_MS);
    onPick(selector, element);
  };

  function move(event: MouseEvent) {
    const target = event.target;
    if (target instanceof Element && target !== host && target !== current) {
      children.length = 0;
      select(target);
    }
  }

  function block(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") {
      pick();
    }
  }

  function key(event: KeyboardEvent) {
    const actions: Record<string, () => void> = {
      Escape: cancel,
      Enter: pick,
      ArrowUp: () => {
        const parent = current?.parentElement;
        if (current && parent && parent !== document.documentElement) {
          children.push(current);
          select(parent);
        }
      },
      ArrowDown: () => select(children.pop() ?? current),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      event.stopImmediatePropagation();
      action();
    }
  }

  for (const type of BLOCKED) {
    window.addEventListener(type, block, true);
  }
  window.addEventListener("mousemove", move, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("scroll", draw, true);
  window.addEventListener("resize", draw);
  ctx.onInvalidated(close);
  active = close;
  return close;
}
