import type { ConcreteStrategyId, StrategyId } from "@/lib/model";
import { fnacSpectaclesStrategy } from "./fnac-spectacles";
import { genericStrategy } from "./generic";
import { ticketmasterStrategy } from "./ticketmaster";
import type { SiteStrategy } from "./types";

/** Site-specific strategies, tried in order for "auto". The generic one is the fallback. */
const SITE_STRATEGIES: readonly SiteStrategy[] = [ticketmasterStrategy, fnacSpectaclesStrategy];

const BY_ID: Record<ConcreteStrategyId, SiteStrategy> = {
  generic: genericStrategy,
  ticketmaster: ticketmasterStrategy,
  "fnac-spectacles": fnacSpectaclesStrategy,
};

/** The strategy that knows `url`, or the generic one. */
export function detectStrategy(url: string): SiteStrategy {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return genericStrategy;
  }
  return SITE_STRATEGIES.find((strategy) => strategy.matches(parsed)) ?? genericStrategy;
}

/** Resolves a watcher's strategy setting to an implementation. */
export function resolveStrategy(id: StrategyId, url: string): SiteStrategy {
  return id === "auto" ? detectStrategy(url) : BY_ID[id];
}
