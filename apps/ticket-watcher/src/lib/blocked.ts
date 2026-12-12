import type { BlockReason } from "@/lib/model";

/**
 * Markers of pages that stand between the user and the site: anti-bot challenges and
 * waiting rooms. The extension never interacts with them; it only recognises them so it can
 * wait, slow down, and ask the user to step in.
 */
const CHALLENGE_SELECTOR = [
  "#challenge-form",
  "#challenge-running",
  "#challenge-stage",
  "#cf-challenge-running",
  ".cf-turnstile",
  'iframe[src*="challenges.cloudflare.com"]',
  'script[src*="/cdn-cgi/challenge-platform"]',
  'iframe[src*="captcha-delivery.com"]',
  'script[src*="captcha-delivery.com"]',
].join(", ");

const CHALLENGE_TITLE =
  /^(just a moment|un instant|attention required|checking your browser|vérification|one more step|access denied)/i;

const QUEUE_SELECTOR = [
  'script[src*="queue-it"]',
  'link[href*="queue-it"]',
  "#MainPart_divProgressbar",
  "[data-queueit]",
].join(", ");

const QUEUE_HOST = /(^|\.)queue-it\.net$/i;

/** Recognises a blocking page from its document, HTTP status (fetch only) and URL. */
export function detectBlocked(
  doc: Document | null,
  status: number | null,
  url: string | null = null,
): BlockReason | null {
  if (url && isQueueUrl(url)) {
    return "queue";
  }
  if (doc) {
    if (doc.querySelector(CHALLENGE_SELECTOR) || CHALLENGE_TITLE.test(doc.title.trim())) {
      return "challenge";
    }
    if (doc.querySelector(QUEUE_SELECTOR) && /queue|file d'attente/i.test(doc.title)) {
      return "queue";
    }
  }
  if (status === 429) {
    return "rate-limited";
  }
  // A 503 without challenge markers is a plain server error, handled as a failed check.
  return status === 403 ? "forbidden" : null;
}

function isQueueUrl(url: string): boolean {
  try {
    return QUEUE_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
