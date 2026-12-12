import { afterEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { defineMessaging, isTrustedSender } from "./messaging";

const protocol = {
  add: { input: z.object({ a: z.number(), b: z.number() }), output: z.number() },
  ping: { input: z.undefined(), output: z.literal("pong") },
};

// The fake browser does not fill `sender.id`, so trust is injected here.
const messaging = defineMessaging(protocol, { isTrusted: () => true });

afterEach(() => messaging.removeAllListeners());

describe("isTrustedSender", () => {
  test("only trusts the same extension id", () => {
    expect(isTrustedSender({ id: "abc" }, "abc")).toBe(true);
    expect(isTrustedSender({ id: "evil" }, "abc")).toBe(false);
    expect(isTrustedSender({}, "abc")).toBe(false);
  });
});

describe("defineMessaging", () => {
  test("delivers typed messages and answers", async () => {
    messaging.onMessage("add", ({ a, b }) => a + b);
    messaging.onMessage("ping", () => "pong" as const);
    expect(await messaging.sendMessage("add", { a: 2, b: 3 })).toBe(5);
    expect(await messaging.sendMessage("ping", undefined)).toBe("pong");
  });

  test("rejects invalid payloads before sending", async () => {
    // @ts-expect-error -- deliberately wrong payload
    await expect(messaging.sendMessage("add", { a: "2", b: 3 })).rejects.toThrow();
  });

  test("rejects handler answers that break the contract", async () => {
    // @ts-expect-error -- deliberately wrong answer
    messaging.onMessage("add", () => "five");
    await expect(messaging.sendMessage("add", { a: 2, b: 3 })).rejects.toThrow();
  });
});

test("rejects messages from untrusted senders", async () => {
  const guarded = defineMessaging(protocol, { isTrusted: () => false });
  guarded.onMessage("ping", () => "pong" as const);
  await expect(guarded.sendMessage("ping", undefined)).rejects.toThrow(/untrusted sender/);
  guarded.removeAllListeners();
});
