import { createLogger } from "@repo/extension-kit/logger";
import { type Browser, browser } from "wxt/browser";
import { onBlocked, PASSIVE_WAIT_MS } from "./escalation";
import { currentLanguage, setLanguage, t } from "./i18n";
import { decideItems, describeItems, rememberIds } from "./items";
import { blockLabel } from "./labels";
import {
  type BlockReason,
  type Delivery,
  MAX_CANDIDATES_PER_ORIGIN,
  type RequestCandidate,
  type RollingParam,
  type Runtime,
  type Watcher,
  type WatcherPatch,
  type WatchSpec,
} from "./model";
import { type Alert, type AlertKind, dispatchAlert } from "./notifiers";
import { type CheckResult, messaging } from "./protocol";
import { blockRetryDelayMs, nextCheckAt, OBSERVE_INTERVAL_MS } from "./schedule";
import {
  channels,
  fastRefresh,
  initialRuntime,
  MAX_WATCHERS,
  requestCandidates,
  runtime,
  settings,
  watchers,
} from "./storage";
import { classifyTab, pushSample } from "./throttle";

const log = createLogger("engine");

const CONTENT_SCRIPT = "/content-scripts/watcher.js";
const OFFSCREEN_URL = "/offscreen.html";
const DEFAULT_INTERVAL_SEC = 5;
/** Time a single-page app gets to render after a reload before the page is judged. */
const SETTLE_AFTER_RELOAD_MS = 4_000;
const LOAD_TIMEOUT_MS = 30_000;
const POLL_MS = 250;
const REMINDER_DELAY_MIN = 0.5;
export const WATCHDOG_ALARM = "watchdog";
/** Clock period while a fast refresh runs. */
const FAST_TICK_MS = 250;
export const REMINDER_PREFIX = "remind:";
export const NOTIFICATION_PREFIX = "tw:";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------------------------
// Storage: every write goes through one queue, so concurrent checks never lose an update.
// ---------------------------------------------------------------------------------------------

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

function updateRuntime(id: string, change: (current: Runtime) => Runtime): Promise<Runtime> {
  return serial(async () => {
    const all = await runtime.getValue();
    const next = change(all[id] ?? initialRuntime(Date.now()));
    await runtime.setValue({ ...all, [id]: next });
    return next;
  });
}

function updateWatcher(
  id: string,
  change: (current: Watcher) => Watcher | null,
): Promise<Watcher | null> {
  return serial(async () => {
    const list = await watchers.getValue();
    const current = list.find((watcher) => watcher.id === id);
    if (!current) {
      return null;
    }
    const next = change(current);
    await watchers.setValue(
      next === null
        ? list.filter((watcher) => watcher.id !== id)
        : list.map((watcher) => (watcher.id === id ? next : watcher)),
    );
    return next;
  });
}

async function getWatcher(id: string): Promise<Watcher | undefined> {
  return (await watchers.getValue()).find((watcher) => watcher.id === id);
}

async function getRuntime(id: string): Promise<Runtime> {
  return (await runtime.getValue())[id] ?? initialRuntime(Date.now());
}

const isActive = (watcher: Watcher) => watcher.status === "running" || watcher.status === "blocked";

// ---------------------------------------------------------------------------------------------
// Clock: an offscreen document ticks every second; an alarm keeps it alive.
// ---------------------------------------------------------------------------------------------

let creatingOffscreen: Promise<void> | null = null;

async function hasOffscreen(): Promise<boolean> {
  const contexts = await browser.runtime.getContexts({
    contextTypes: [browser.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  return contexts.length > 0;
}

export async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) {
    return;
  }
  creatingOffscreen ??= browser.offscreen
    .createDocument({
      url: browser.runtime.getURL(OFFSCREEN_URL),
      reasons: [browser.offscreen.Reason.WORKERS, browser.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "Clock for ticket checks every few seconds, and the alert sound.",
    })
    .finally(() => {
      creatingOffscreen = null;
    });
  await creatingOffscreen;
}

async function closeOffscreen(): Promise<void> {
  if (await hasOffscreen()) {
    await browser.offscreen.closeDocument();
  }
}

/** Starts or stops the clock, keep-awake and badge to match the watchers. */
export async function syncResources(list: readonly Watcher[]): Promise<void> {
  const fast = await fastRefresh.getValue();
  const fastActive = fast?.status === "calibrating" || fast?.status === "running";
  const active = list.some(isActive) || fastActive;
  if (active) {
    await ensureOffscreen();
    browser.power.requestKeepAwake("system");
    await messaging
      .sendMessage("setTickRate", { ms: fastActive ? FAST_TICK_MS : 1_000 })
      .catch((error: unknown) => log.debug("tick rate not set", error));
  } else {
    browser.power.releaseKeepAwake();
    await closeOffscreen();
  }
  await updateBadge(list);
}

async function updateBadge(list: readonly Watcher[]): Promise<void> {
  const available = list.some((watcher) => watcher.status === "available");
  const blocked = list.some((watcher) => watcher.status === "blocked");
  const running = list.filter(isActive).length;
  const [text, color] = available
    ? ["!", "#15803d"]
    : blocked
      ? ["?", "#b45309"]
      : [running > 0 ? String(running) : "", "#404040"];
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({ color });
}

// ---------------------------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------------------------

const inFlight = new Set<string>();

/** Called every second by the clock (and by the watchdog alarm): runs every due watcher. */
export async function tick(now = Date.now()): Promise<void> {
  const [list, states] = await Promise.all([watchers.getValue(), runtime.getValue()]);
  for (const watcher of list) {
    const due = (states[watcher.id]?.nextCheckAt ?? 0) <= now;
    if (isActive(watcher) && due && !inFlight.has(watcher.id)) {
      inFlight.add(watcher.id);
      void runWatcher(watcher.id).finally(() => inFlight.delete(watcher.id));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------------------------

export async function getTab(tabId: number): Promise<Browser.tabs.Tab | null> {
  try {
    return await browser.tabs.get(tabId);
  } catch {
    return null;
  }
}

async function tabMode(tab: Browser.tabs.Tab) {
  try {
    const window = await browser.windows.get(tab.windowId, { populate: true });
    return classifyTab({
      active: tab.active,
      windowTabCount: window.tabs?.length ?? 0,
      windowState: window.state,
    });
  } catch {
    return "unknown" as const;
  }
}

/** Injects the reader into the tab unless it already answers. */
export async function ensureInjected(tabId: number): Promise<void> {
  try {
    await messaging.sendMessage("ping", undefined, tabId);
  } catch {
    await browser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT] });
  }
}

export async function waitForLoad(tabId: number): Promise<void> {
  const deadline = Date.now() + LOAD_TIMEOUT_MS;
  await sleep(POLL_MS); // Let the navigation start before reading the status.
  while (Date.now() < deadline) {
    const tab = await getTab(tabId);
    if (!tab) {
      throw new Error("tabClosed");
    }
    if (tab.status === "complete") {
      return;
    }
    await sleep(POLL_MS);
  }
}

/**
 * Whether the tab still shows the watched page: same origin and path, or only the same
 * origin for a request watcher (the request does not depend on the page shown).
 */
function showsWatchedPage(tab: Browser.tabs.Tab, watcher: Watcher): boolean {
  if (!tab.url) {
    return false;
  }
  try {
    const a = new URL(tab.url);
    const b = new URL(watcher.url);
    const samePath = watcher.spec.source === "request" || a.pathname === b.pathname;
    return a.origin === b.origin && samePath;
  } catch {
    return false;
  }
}

async function check(
  watcher: Watcher,
  tabId: number,
  source: "fetch" | "dom",
  settleMs = 0,
  spec: WatchSpec = watcher.spec,
): Promise<CheckResult> {
  await ensureInjected(tabId);
  return messaging.sendMessage(
    "check",
    { source, url: watcher.url, strategy: watcher.strategy, spec, settleMs },
    tabId,
  );
}

/** Language of alerts and item descriptions (the user's choice, not only the browser's). */
async function alertLocale(): Promise<string> {
  await setLanguage((await settings.getValue()).language).catch((error: unknown) =>
    log.warn("language not loaded", error),
  );
  return currentLanguage();
}

/**
 * Final decision for a request watcher: elements already reported do not alert again
 * ("new elements"), and the detail lists the elements in the user's language.
 */
async function judgeItems(
  spec: WatchSpec,
  result: CheckResult,
  seenIds: readonly string[],
): Promise<{ result: CheckResult; reported: string[] }> {
  if (spec.source !== "request" || result.items === null) {
    return { result, reported: [] };
  }
  const decision = decideItems(result.items, spec.condition, seenIds);
  const listed =
    decision.items.length > 0 ? describeItems(decision.items, await alertLocale()) : "";
  const detail = listed ? `${decision.count} · ${listed}` : String(decision.count);
  return {
    result: {
      ...result,
      availability: {
        state: decision.state,
        reason: decision.reason,
        detail: detail.slice(0, 300),
        selector: null,
      },
    },
    reported: decision.state === "available" ? rememberIds(seenIds, decision.items) : [...seenIds],
  };
}

async function reloadAndRead(watcher: Watcher, tabId: number): Promise<CheckResult> {
  await browser.tabs.reload(tabId, { bypassCache: true });
  await waitForLoad(tabId);
  return check(watcher, tabId, "dom", SETTLE_AFTER_RELOAD_MS);
}

// ---------------------------------------------------------------------------------------------
// One check
// ---------------------------------------------------------------------------------------------

async function pauseWith(id: string, error: string): Promise<void> {
  await updateWatcher(id, (watcher) => ({ ...watcher, status: "paused" }));
  await updateRuntime(id, (state) => ({ ...state, lastError: error }));
}

/** Records the start of a check: real delay since the previous one, tab placement. */
async function startCheck(watcher: Watcher, tab: Browser.tabs.Tab, now: number): Promise<Runtime> {
  const mode = await tabMode(tab);
  return updateRuntime(watcher.id, (current) => ({
    ...current,
    intervalsMs:
      current.lastCheckAt === null
        ? current.intervalsMs
        : pushSample(current.intervalsMs, now - current.lastCheckAt),
    lastCheckAt: now,
    checks: current.checks + 1,
    tabMode: mode,
    // Provisional: replaced once the check ends; prevents a second start meanwhile.
    nextCheckAt: now + watcher.intervalSec * 1000,
  }));
}

/** The user was asked to clear a blocking page: only read the live tab, never reload it. */
async function observeBlocked(watcher: Watcher, tabId: number, now: number): Promise<void> {
  const observed = await check(watcher, tabId, "dom");
  if (observed.blocked) {
    await updateRuntime(watcher.id, (current) => ({
      ...current,
      nextCheckAt: now + OBSERVE_INTERVAL_MS,
    }));
    return;
  }
  await clearBlock(watcher);
  await applyResult(watcher, observed, now);
}

/** Reads the watched page the way the watcher is set up to; null if the tab went elsewhere. */
async function readWatchedPage(
  watcher: Watcher,
  tab: Browser.tabs.Tab & { id: number },
  state: Runtime,
): Promise<{ result: CheckResult; source: "fetch" | "reload" } | null> {
  if (watcher.spec.source === "request") {
    return showsWatchedPage(tab, watcher)
      ? { result: await check(watcher, tab.id, "fetch"), source: "fetch" }
      : null;
  }
  const useReload = watcher.mode === "reload" || (watcher.mode === "auto" && state.fetchUnusable);
  if (useReload) {
    return showsWatchedPage(tab, watcher)
      ? { result: await reloadAndRead(watcher, tab.id), source: "reload" }
      : null;
  }
  const result = await check(watcher, tab.id, "fetch");
  const unreadable = !result.blocked && result.availability.state === "unknown";
  // The fetched copy says nothing (page built by JavaScript): read the real page instead.
  if (watcher.mode === "auto" && unreadable && showsWatchedPage(tab, watcher)) {
    await updateRuntime(watcher.id, (current) => ({ ...current, fetchUnusable: true }));
    return { result: await reloadAndRead(watcher, tab.id), source: "reload" };
  }
  return { result, source: "fetch" };
}

async function runWatcher(id: string): Promise<void> {
  const watcher = await getWatcher(id);
  if (!watcher || !isActive(watcher)) {
    return;
  }
  const tab = watcher.tabId === null ? null : await getTab(watcher.tabId);
  if (tab?.id === undefined) {
    await pauseWith(id, "tabClosed");
    return;
  }
  const liveTab = { ...tab, id: tab.id };
  const now = Date.now();
  const state = await startCheck(watcher, liveTab, now);

  try {
    if (state.block?.notified) {
      await observeBlocked(watcher, liveTab.id, now);
      return;
    }
    const read = await readWatchedPage(watcher, liveTab, state);
    if (!read) {
      await pauseWith(id, "navigated");
      return;
    }
    if (read.result.blocked) {
      await handleBlocked(watcher, liveTab.id, read.result.blocked, read.source, now);
      return;
    }
    if (state.block) {
      await clearBlock(watcher);
    }
    await applyResult(watcher, read.result, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn("check failed", id, message);
    await updateRuntime(id, (current) => ({
      ...current,
      errors: current.errors + 1,
      lastError: message.slice(0, 300),
      nextCheckAt: nextCheckAt(Date.now(), watcher.intervalSec * 1000, current.errors + 1),
    }));
  }
}

async function applyResult(watcher: Watcher, checked: CheckResult, now: number): Promise<void> {
  const intervalMs = watcher.intervalSec * 1000;
  const { status } = checked;
  if (status !== null && status >= 400) {
    await updateRuntime(watcher.id, (current) => ({
      ...current,
      errors: current.errors + 1,
      lastError: `HTTP ${status}`,
      nextCheckAt: nextCheckAt(now, intervalMs, current.errors + 1),
    }));
    return;
  }
  const previous = await getRuntime(watcher.id);
  const { result, reported } = await judgeItems(watcher.spec, checked, previous.seenIds);
  const { availability } = result;
  await updateRuntime(watcher.id, (current) => ({
    ...current,
    seenIds: reported,
    errors: 0,
    lastError: null,
    lastState: availability.state,
    reason: availability.reason,
    detail: availability.detail,
    selector: availability.selector,
    nextCheckAt: nextCheckAt(now, intervalMs, 0),
  }));
  if (availability.state === "available" && previous.lastState !== "available") {
    await onAvailable(watcher, availability.detail, availability.selector);
  }
}

// ---------------------------------------------------------------------------------------------
// Blocking pages: wait, slow down, then ask the user. Never interact with the page.
// ---------------------------------------------------------------------------------------------

async function clearBlock(watcher: Watcher): Promise<void> {
  await updateRuntime(watcher.id, (current) => ({ ...current, block: null }));
  if (watcher.status === "blocked") {
    await updateWatcher(watcher.id, (current) => ({ ...current, status: "running" }));
  }
  await browser.notifications.clear(`${NOTIFICATION_PREFIX}blocked:${watcher.id}`);
}

async function handleBlocked(
  watcher: Watcher,
  tabId: number,
  reason: BlockReason,
  source: "fetch" | "reload",
  now: number,
): Promise<void> {
  const intervalMs = watcher.intervalSec * 1000;
  if (reason === "rate-limited") {
    await updateRuntime(watcher.id, (current) => ({
      ...current,
      errors: current.errors + 1,
      lastError: "HTTP 429",
      nextCheckAt: nextCheckAt(now, intervalMs, current.errors + 1),
    }));
    return;
  }

  const state = await getRuntime(watcher.id);
  const { block, action } = onBlocked(state.block, reason, now);
  await updateRuntime(watcher.id, (current) => ({ ...current, block }));

  if (action === "passive-wait") {
    const cleared = await waitPassively(watcher, tabId);
    if (cleared) {
      // Real navigation gets through where the fetched copy did not: stop fetching.
      await updateRuntime(watcher.id, (current) => ({
        ...current,
        fetchUnusable: current.fetchUnusable || source === "fetch",
      }));
      await clearBlock(watcher);
      await applyResult(watcher, cleared, Date.now());
      return;
    }
    await updateRuntime(watcher.id, (current) => ({
      ...current,
      nextCheckAt: Date.now() + blockRetryDelayMs(intervalMs, block.attempts),
    }));
    return;
  }

  if (action === "notify") {
    await updateWatcher(watcher.id, (current) => ({ ...current, status: "blocked" }));
    await sendAlert("blocked", watcher, blockLabel(reason));
  }
  await updateRuntime(watcher.id, (current) => ({
    ...current,
    nextCheckAt: Date.now() + OBSERVE_INTERVAL_MS,
  }));
}

/** Reloads once, then only reads the live page for up to PASSIVE_WAIT_MS. */
async function waitPassively(watcher: Watcher, tabId: number): Promise<CheckResult | null> {
  const deadline = Date.now() + PASSIVE_WAIT_MS;
  await browser.tabs.reload(tabId);
  while (Date.now() < deadline) {
    try {
      await waitForLoad(tabId);
      const result = await check(watcher, tabId, "dom");
      if (!result.blocked) {
        return result;
      }
    } catch (error) {
      log.debug("passive wait: page not readable yet", error);
    }
    await sleep(2_000);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------------------------

/** What an alert is about: a watcher, or the fast refresh of a tab. */
export interface AlertTarget {
  id: string;
  title: string;
  url: string;
}

function buildAlert(kind: AlertKind, watcher: AlertTarget | null, detail: string): Alert {
  const name = watcher?.title || watcher?.url || "";
  const content: Record<AlertKind, [string, string]> = {
    available: [t("alertAvailableTitle"), t("alertAvailableMessage", [name, detail])],
    reminder: [t("alertReminderTitle"), t("alertAvailableMessage", [name, detail])],
    blocked: [t("alertBlockedTitle"), t("alertBlockedMessage", [name, detail])],
    test: [t("alertTestTitle"), t("alertTestMessage")],
  };
  const [title, message] = content[kind];
  return {
    kind,
    watcherId: watcher?.id ?? null,
    title,
    message,
    url: watcher?.url ?? "https://ntfy.sh",
    actionLabel: t("alertAction"),
  };
}

async function showDesktop(alert: Alert, sound: boolean): Promise<void> {
  const id = `${NOTIFICATION_PREFIX}${alert.kind === "reminder" ? "available" : alert.kind}:${alert.watcherId ?? "test"}`;
  await browser.notifications.create(id, {
    type: "basic",
    iconUrl: browser.runtime.getURL("/icon/128.png"),
    title: alert.title,
    message: alert.message,
    priority: 2,
    requireInteraction: alert.kind !== "test",
    buttons: alert.watcherId ? [{ title: t("alertAction") }, { title: t("dismissAlert") }] : [],
  });
  if (sound) {
    await ensureOffscreen();
    await messaging
      .sendMessage("playSound", { kind: alert.kind === "blocked" ? "blocked" : "available" })
      .catch((error: unknown) => log.warn("sound failed", error));
  }
}

export async function sendAlert(
  kind: AlertKind,
  watcher: AlertTarget | null,
  detail: string,
  record = true,
) {
  // Alerts are written in the language picked in the settings, not only the browser's.
  await setLanguage((await settings.getValue()).language).catch((error: unknown) =>
    log.warn("language not loaded", error),
  );
  const deliveries = await dispatchAlert(
    buildAlert(kind, watcher, detail),
    await channels.getValue(),
    {
      fetch: (url, init) => fetch(url, init),
      showDesktop,
    },
  );
  if (watcher && record) {
    await updateRuntime(watcher.id, (current) => ({ ...current, deliveries }));
  }
  for (const delivery of deliveries.filter((item) => !item.ok)) {
    log.warn("alert not delivered", delivery.channel, delivery.error);
  }
  return deliveries;
}

async function onAvailable(watcher: Watcher, detail: string, selector: string | null) {
  // Stop checking: a reload now would throw the user out of the purchase.
  await updateWatcher(watcher.id, (current) => ({ ...current, status: "available" }));
  await updateRuntime(watcher.id, (current) => ({
    ...current,
    availableAt: Date.now(),
    acknowledged: false,
  }));
  await sendAlert("available", watcher, detail);
  await browser.alarms.create(`${REMINDER_PREFIX}${watcher.id}`, {
    delayInMinutes: REMINDER_DELAY_MIN,
  });
  if (selector && watcher.tabId !== null) {
    await messaging.sendMessage("highlight", { selector }, watcher.tabId).catch(() => false);
  }
}

/** Reminder alarm: sends the alert again if nobody reacted. */
export async function remind(id: string): Promise<void> {
  const [watcher, state] = await Promise.all([getWatcher(id), getRuntime(id)]);
  if (watcher?.status === "available" && !state.acknowledged) {
    await sendAlert("reminder", watcher, state.detail);
  }
}

export function testAlert(): Promise<Delivery[]> {
  return sendAlert("test", null, "");
}

// ---------------------------------------------------------------------------------------------
// Commands from the UI
// ---------------------------------------------------------------------------------------------

export async function createWatcher(tabId: number, url: string, title: string): Promise<string> {
  const id = await serial(async () => {
    const list = await watchers.getValue();
    const existing = list.find((watcher) => watcher.tabId === tabId);
    if (existing) {
      return existing.id;
    }
    if (list.length >= MAX_WATCHERS) {
      throw new Error(`At most ${MAX_WATCHERS} watchers`);
    }
    const watcher: Watcher = {
      id: crypto.randomUUID(),
      url,
      title: title.slice(0, 200),
      tabId,
      strategy: "auto",
      mode: "auto",
      intervalSec: DEFAULT_INTERVAL_SEC,
      spec: { source: "site" },
      editorMode: "easy",
      status: "running",
      createdAt: Date.now(),
    };
    await watchers.setValue([...list, watcher]);
    return watcher.id;
  });
  await updateRuntime(id, () => initialRuntime(Date.now()));
  // A discarded tab cannot be read: keep this one in memory.
  await browser.tabs.update(tabId, { autoDiscardable: false });
  return id;
}

/** Copies the fields the patch really sets (an absent key keeps the current value). */
export function applyPatch(watcher: Watcher, patch: WatcherPatch): Watcher {
  return {
    ...watcher,
    ...(patch.title === undefined ? {} : { title: patch.title }),
    ...(patch.strategy === undefined ? {} : { strategy: patch.strategy }),
    ...(patch.mode === undefined ? {} : { mode: patch.mode }),
    ...(patch.intervalSec === undefined ? {} : { intervalSec: patch.intervalSec }),
    ...(patch.spec === undefined ? {} : { spec: patch.spec }),
    ...(patch.editorMode === undefined ? {} : { editorMode: patch.editorMode }),
  };
}

export async function editWatcher(id: string, patch: WatcherPatch): Promise<boolean> {
  const next = await updateWatcher(id, (watcher) => applyPatch(watcher, patch));
  if (next) {
    // New settings deserve a fresh start: retry fetching, check now.
    await updateRuntime(id, (current) => ({
      ...current,
      fetchUnusable: false,
      intervalsMs: [],
      // Another condition: elements seen so far say nothing about it.
      seenIds: patch.spec === undefined ? current.seenIds : [],
      nextCheckAt: Date.now(),
    }));
  }
  return next !== null;
}

// ---------------------------------------------------------------------------------------------
// Expert editor: requests of the watched tab, preview, trial check
// ---------------------------------------------------------------------------------------------

async function watcherTab(id: string): Promise<{ watcher: Watcher; tabId: number }> {
  const watcher = await getWatcher(id);
  const tab = watcher?.tabId == null ? null : await getTab(watcher.tabId);
  if (!watcher || tab?.id === undefined) {
    throw new Error("tabClosed");
  }
  await ensureInjected(tab.id);
  return { watcher, tabId: tab.id };
}

const originOf = (url: string) => new URL(url).origin;

/** Merges newly seen request URLs into the stored candidates of their site (newest first). */
export function mergeCandidates(
  stored: readonly RequestCandidate[],
  urls: readonly string[],
  now: number,
): RequestCandidate[] {
  const known = new Map(stored.map((candidate) => [candidate.url, candidate]));
  const fresh = urls.map((url) => ({ url, json: known.get(url)?.json ?? null, seenAt: now }));
  const rest = stored.filter((candidate) => !urls.includes(candidate.url));
  return [...fresh, ...rest].slice(0, MAX_CANDIDATES_PER_ORIGIN);
}

/** Lists the data requests the watched page made and remembers them for its site. */
export async function discoverRequests(id: string): Promise<RequestCandidate[]> {
  const { watcher, tabId } = await watcherTab(id);
  const urls = await messaging.sendMessage("listRequests", undefined, tabId);
  const origin = originOf(watcher.url);
  return serial(async () => {
    const all = await requestCandidates.getValue();
    const merged = mergeCandidates(all[origin] ?? [], urls, Date.now());
    await requestCandidates.setValue({ ...all, [origin]: merged });
    return merged;
  });
}

/** Replays a request once from the watched tab; remembers whether it answered JSON. */
export async function previewRequest(id: string, url: string, rolling: RollingParam[]) {
  const { watcher, tabId } = await watcherTab(id);
  if (originOf(url) !== originOf(watcher.url)) {
    throw new Error("crossOrigin");
  }
  const preview = await messaging.sendMessage("preview", { url, rolling }, tabId);
  const json = /json/i.test(preview.contentType) || /^\s*[[{]/.test(preview.body);
  await serial(async () => {
    const all = await requestCandidates.getValue();
    const origin = originOf(url);
    const merged = mergeCandidates(all[origin] ?? [], [url], Date.now()).map((candidate) =>
      candidate.url === url ? { ...candidate, json } : candidate,
    );
    await requestCandidates.setValue({ ...all, [origin]: merged });
  });
  return preview;
}

/** One check with a draft spec: nothing is stored, every element counts as new. */
export async function testSpec(id: string, spec: WatchSpec): Promise<CheckResult> {
  const { watcher, tabId } = await watcherTab(id);
  const draft = { ...watcher, spec };
  const fetched = await check(draft, tabId, "fetch", 0, spec);
  const unreadable =
    spec.source !== "request" && !fetched.blocked && fetched.availability.state === "unknown";
  const result = unreadable ? await check(draft, tabId, "dom", 0, spec) : fetched;
  return (await judgeItems(spec, result, [])).result;
}

export async function pause(id: string): Promise<boolean> {
  return (await updateWatcher(id, (watcher) => ({ ...watcher, status: "paused" }))) !== null;
}

export async function resume(id: string): Promise<boolean> {
  const watcher = await getWatcher(id);
  if (!watcher || watcher.tabId === null || !(await getTab(watcher.tabId))) {
    return false;
  }
  await updateWatcher(id, (current) => ({ ...current, status: "running" }));
  await updateRuntime(id, (current) => ({
    ...current,
    block: null,
    errors: 0,
    lastError: null,
    lastState: "unknown",
    acknowledged: true,
    intervalsMs: [],
    lastCheckAt: null,
    nextCheckAt: Date.now(),
  }));
  await browser.tabs.update(watcher.tabId, { autoDiscardable: false });
  await clearAlerts(id);
  return true;
}

export async function remove(id: string): Promise<boolean> {
  const removed = (await updateWatcher(id, () => null)) === null;
  await serial(async () => {
    const { [id]: _removed, ...rest } = await runtime.getValue();
    await runtime.setValue(rest);
  });
  await clearAlerts(id);
  return removed;
}

async function clearAlerts(id: string): Promise<void> {
  await browser.alarms.clear(`${REMINDER_PREFIX}${id}`);
  await browser.notifications.clear(`${NOTIFICATION_PREFIX}available:${id}`);
  await browser.notifications.clear(`${NOTIFICATION_PREFIX}blocked:${id}`);
}

export async function acknowledge(id: string): Promise<boolean> {
  await updateRuntime(id, (current) => ({ ...current, acknowledged: true }));
  await clearAlerts(id);
  return true;
}

/** Brings the watched tab to the front and highlights what was found. */
export async function focus(id: string): Promise<boolean> {
  const watcher = await getWatcher(id);
  const tab = watcher?.tabId == null ? null : await getTab(watcher.tabId);
  if (!watcher || !tab?.id) {
    return false;
  }
  await browser.windows.update(tab.windowId, { focused: true, state: "normal" });
  await browser.tabs.update(tab.id, { active: true });
  const { selector } = await getRuntime(id);
  if (selector) {
    await ensureInjected(tab.id).catch(() => undefined);
    await messaging.sendMessage("highlight", { selector }, tab.id).catch(() => false);
  }
  return true;
}

/** Moves the watched tab into a window of its own: Chrome does not throttle it there. */
export async function moveToWindow(id: string): Promise<boolean> {
  const watcher = await getWatcher(id);
  if (watcher?.tabId == null || !(await getTab(watcher.tabId))) {
    return false;
  }
  await browser.windows.create({ tabId: watcher.tabId, state: "normal", focused: true });
  await updateRuntime(id, (current) => ({ ...current, intervalsMs: [] }));
  return true;
}

/** A watched tab was closed: pause its watcher. */
export async function onTabRemoved(tabId: number): Promise<void> {
  const list = await watchers.getValue();
  for (const watcher of list.filter((item) => item.tabId === tabId)) {
    await updateWatcher(watcher.id, (current) => ({ ...current, tabId: null, status: "paused" }));
    await updateRuntime(watcher.id, (current) => ({ ...current, lastError: "tabClosed" }));
  }
}

/** Notification id → watcher id and kind. */
export function parseNotificationId(id: string): { kind: string; watcherId: string } | null {
  if (!id.startsWith(NOTIFICATION_PREFIX)) {
    return null;
  }
  const [kind, watcherId] = id.slice(NOTIFICATION_PREFIX.length).split(":");
  return kind && watcherId && watcherId !== "test" ? { kind, watcherId } : null;
}
