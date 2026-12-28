import { expect, test } from "bun:test";
import { digestPassword, isPassword } from "./password";

test("only the right password is accepted, and it is not kept", async () => {
  const digest = await digestPassword("été 1");
  expect(JSON.stringify(digest)).not.toContain("été");
  expect(await isPassword(digest, "e\u0301te\u0301 1")).toBe(true);
  expect(await isPassword(digest, "Été 1")).toBe(false);
  expect(await isPassword(digest, "")).toBe(false);
});

test("the same password gives another digest each time", async () => {
  expect((await digestPassword("a")).hash).not.toBe((await digestPassword("a")).hash);
});
