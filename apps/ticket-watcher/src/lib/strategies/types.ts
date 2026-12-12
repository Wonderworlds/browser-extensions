import type { AvailabilityState, ConcreteStrategyId, ReasonCode } from "@/lib/model";

/** Result of reading one page. */
export interface Availability {
  state: AvailabilityState;
  /** Why: the UI turns it into a localized sentence. */
  reason: ReasonCode;
  /** Text from the page backing the reason (button label, matched words...). */
  detail: string;
  /** CSS selector of the element that proves availability, used to highlight it. */
  selector: string | null;
}

/**
 * Strategy pattern: one implementation per ticketing site. The background and the content
 * script only know this interface; `registry.ts` picks the implementation for a URL.
 */
export interface SiteStrategy {
  readonly id: ConcreteStrategyId;
  /** Whether this strategy knows the site serving `url`. */
  matches(url: URL): boolean;
  /**
   * Reads availability from a document: the live page or a fetched copy parsed with
   * DOMParser. Used when the watcher has no condition of its own.
   */
  detect(doc: Document): Availability;
}
