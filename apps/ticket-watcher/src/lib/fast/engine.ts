import { createLogger } from "@repo/extension-kit/logger";
import { browser } from "wxt/browser";
import { ensureInjected, getTab, sendAlert, syncResources, waitForLoad } from "../engine";
import { blockLabel, fastReasonLabel } from "../labels";
import { FAST_ID, type FastSettings, type FastState } from "../model";
import { messaging } from "../protocol";
import { fastRefresh, watchers } from "../storage";
import { pushSample } from "../throttle";
import { diffSnapshots } from "./diff";
import { CALIBRATION_RELOADS, learnNoise, NO_NOISE } from "./noise";
import { isRelevant, scoreChange } from "./score";
import type { Snapshot } from "./snapshot";

/**
 * Fast refresh of one tab: reload every 0.5–5 s, compare the page text with the one at start,
 * alert on a relevant change, then stop so the user can buy. Driven by the offscreen clock.
 */

const log = createLogger("fast");

export const FAST_REMINDER_ALARM = "fast-remind";
const REMINDER_DELAY_MIN = 0.5;
/** Time scripts of a freshly loaded page get before it is read. */
const SETTLE_MS = 300;
const MAX_ERRORS = 3;

let inFlight = false;
let errors = 0;

const isActive = (state: FastState | null): state is FastState =>
  state?.status === "calibrating" || state?.status === "running";

const target = (state: FastState) => ({ id: FAST_ID, title: state.title, url: state.url });

async function update(change: (state: FastState) => FastState): Promise<FastState | null> {
  const state = await fastRefresh.getValue();
  if (!state) {
    return null;
  }
  const next = change(state);
  await fastRefresh.setValue(next);
  return next;
}

async function resync(): Promise<void> {
  await syncResources(await watchers.getValue());
}

/** Same origin and path: a reload that ends on another page stops the fast refresh. */
function samePage(url: string | undefined, watched: string): boolean {
  try {
    const a = new URL(url ?? "");
    const b = new URL(watched);
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch {
    return false;
  }
}

export async function startFast(
  tab: { tabId: number; url: string; title: string },
  settings: FastSettings,
): Promise<boolean> {
  errors = 0;
  await fastRefresh.setValue({
    ...settings,
    ...tab,
    title: tab.title.slice(0, 200),
    status: "calibrating",
    startedAt: Date.now(),
    reloads: 0,
    lastLoadedAt: null,
    intervalsMs: [],
    baseline: null,
    noise: NO_NOISE,
    lastScore: 0,
    reasons: [],
    highlight: null,
    acknowledged: false,
    error: null,
    block: null,
  });
  await browser.tabs.update(tab.tabId, { autoDiscardable: false });
  await resync();
  return true;
}

export async function updateFast(settings: Pick<FastSettings, "intervalMs" | "sensitivity">) {
  return (await update((state) => ({ ...state, ...settings }))) !== null;
}

export async function stopFast(error: string | null = null): Promise<boolean> {
  const stopped = await update((state) =>
    isActive(state) ? { ...state, status: "stopped", error } : state,
  );
  await browser.alarms.clear(FAST_REMINDER_ALARM);
  await resync();
  return stopped !== null;
}

export async function acknowledgeFast(): Promise<boolean> {
  await update((state) => ({ ...state, acknowledged: true }));
  await browser.alarms.clear(FAST_REMINDER_ALARM);
  await browser.notifications.clear(`tw:available:${FAST_ID}`);
  await browser.notifications.clear(`tw:blocked:${FAST_ID}`);
  return true;
}

export async function focusFast(): Promise<boolean> {
  const state = await fastRefresh.getValue();
  const tab = state ? await getTab(state.tabId) : null;
  if (!state || tab?.id === undefined) {
    return false;
  }
  await browser.windows.update(tab.windowId, { focused: true });
  await browser.tabs.update(tab.id, { active: true });
  if (state.highlight) {
    await messaging
      .sendMessage("highlight", { selector: state.highlight }, tab.id)
      .catch(() => false);
  }
  return true;
}

export async function remindFast(): Promise<void> {
  const state = await fastRefresh.getValue();
  if (state?.status === "changed" && !state.acknowledged) {
    await sendAlert("reminder", target(state), describe(state), false);
  }
}

export async function onFastTabRemoved(tabId: number): Promise<void> {
  const state = await fastRefresh.getValue();
  if (state?.tabId === tabId && isActive(state)) {
    await stopFast("tabClosed");
  }
}

const describe = (state: FastState) =>
  state.reasons.map((reason) => fastReasonLabel(reason.kind, reason.text)).join(" · ");

/** Reloads the tab (except for the very first read) and reads it. */
async function read(
  state: FastState,
): Promise<{ snapshot: Snapshot | null; blocked: FastState["block"] }> {
  if (state.baseline !== null) {
    await browser.tabs.reload(state.tabId, { bypassCache: true });
    await waitForLoad(state.tabId);
  }
  await ensureInjected(state.tabId);
  return messaging.sendMessage("snapshot", { zone: state.zone, settleMs: SETTLE_MS }, state.tabId);
}

async function onChanged(state: FastState, relevance: ReturnType<typeof scoreChange>) {
  const next = await update((current) => ({
    ...current,
    status: "changed",
    lastScore: relevance.score,
    reasons: relevance.reasons,
    highlight: relevance.highlight,
    acknowledged: false,
  }));
  await resync();
  if (!next) {
    return;
  }
  if (next.highlight) {
    await messaging
      .sendMessage("highlight", { selector: next.highlight }, next.tabId)
      .catch(() => false);
  }
  await sendAlert("available", target(next), describe(next), false);
  await browser.alarms.create(FAST_REMINDER_ALARM, { delayInMinutes: REMINDER_DELAY_MIN });
  log.info("relevant change", relevance.score, state.url);
}

/** Records one read: baseline, calibration, or comparison. */
async function judge(state: FastState, snapshot: Snapshot, loadedAt: number): Promise<void> {
  const reloads = state.baseline === null ? 0 : state.reloads + 1;
  const timing = {
    lastLoadedAt: loadedAt,
    reloads,
    intervalsMs:
      state.lastLoadedAt === null
        ? state.intervalsMs
        : pushSample(state.intervalsMs, loadedAt - state.lastLoadedAt),
  };
  if (state.baseline === null) {
    await update((current) => ({ ...current, ...timing, baseline: snapshot }));
    return;
  }
  if (reloads <= CALIBRATION_RELOADS) {
    const noise = learnNoise(state.baseline, snapshot, state.noise);
    const status = reloads === CALIBRATION_RELOADS ? "running" : "calibrating";
    await update((current) => ({ ...current, ...timing, noise, status }));
    return;
  }
  const relevance = scoreChange(diffSnapshots(state.baseline, snapshot, state.noise));
  await update((current) => ({ ...current, ...timing, lastScore: relevance.score }));
  if (isRelevant(relevance, state.sensitivity)) {
    await onChanged(state, relevance);
  }
}

async function step(state: FastState): Promise<void> {
  const tab = await getTab(state.tabId);
  if (!tab) {
    await stopFast("tabClosed");
    return;
  }
  if (!samePage(tab.url, state.url)) {
    await stopFast("navigated");
    return;
  }
  const { snapshot, blocked } = await read(state);
  const loadedAt = Date.now();
  if (blocked) {
    // Never try to get past it: stop and let the user deal with it.
    await update((current) => ({
      ...current,
      status: "blocked",
      block: blocked,
      lastLoadedAt: loadedAt,
    }));
    await resync();
    await sendAlert("blocked", target(state), blockLabel(blocked), false);
    return;
  }
  if (!snapshot) {
    await stopFast("invalidZone");
    return;
  }
  errors = 0;
  await judge(state, snapshot, loadedAt);
}

/** Called on every clock tick: runs one reload when due. */
export async function fastTick(now = Date.now()): Promise<void> {
  const state = await fastRefresh.getValue();
  if (inFlight || !isActive(state)) {
    return;
  }
  if (state.lastLoadedAt !== null && now < state.lastLoadedAt + state.intervalMs) {
    return;
  }
  inFlight = true;
  try {
    await step(state);
  } catch (error) {
    errors += 1;
    const message = error instanceof Error ? error.message : String(error);
    log.warn("fast reload failed", message);
    await update((current) => ({
      ...current,
      error: message.slice(0, 300),
      lastLoadedAt: Date.now(),
    }));
    if (errors >= MAX_ERRORS) {
      await stopFast(message.slice(0, 300));
    }
  } finally {
    inFlight = false;
  }
}
