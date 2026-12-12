import { expect, test } from "bun:test";
import { detectBlocked } from "./blocked";
import { html } from "./strategies/test-utils";

test.each([
  ["<title>Just a moment...</title>", null, "challenge"],
  ["<title>Un instant…</title>", null, "challenge"],
  [`<div class="cf-turnstile"></div>`, 403, "challenge"],
  [
    `<script src="https://example.com/cdn-cgi/challenge-platform/h/b/orchestrate"></script>`,
    200,
    "challenge",
  ],
  [`<script src="https://ct.captcha-delivery.com/c.js"></script>`, 403, "challenge"],
  ["<title>Concert</title>", 429, "rate-limited"],
  ["<title>Concert</title>", 403, "forbidden"],
  ["<title>Concert</title>", 503, null],
  ["<title>Concert</title><button>Réserver</button>", 200, null],
] as const)("%p (HTTP %p) -> %p", (source, status, expected) => {
  expect(detectBlocked(html(source), status)).toBe(expected);
});

test("a queue-it URL is a waiting room", () => {
  expect(detectBlocked(null, null, "https://ticketmaster.queue-it.net/?c=x")).toBe("queue");
});

test("a page titled as a queue with queue-it assets is a waiting room", () => {
  const doc = html(
    `<head><title>Vous êtes dans la file d'attente</title><script src="https://static.queue-it.net/script.js"></script></head>`,
  );
  expect(detectBlocked(doc, 200)).toBe("queue");
});

test("queue-it assets alone (no queue page) are not a block", () => {
  const doc = html(
    `<head><title>Concert</title><script src="https://static.queue-it.net/script.js"></script></head>`,
  );
  expect(detectBlocked(doc, 200)).toBeNull();
});
