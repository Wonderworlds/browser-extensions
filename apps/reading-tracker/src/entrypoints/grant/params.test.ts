import { expect, test } from "bun:test";
import { readParams } from "./params";

test("reads the site and its tab", () => {
  expect(readParams("?origin=https%3A%2F%2Fa.test&tab=12")).toEqual({
    origin: "https://a.test",
    tab: 12,
  });
  expect(readParams("?origin=http%3A%2F%2F127.0.0.1%3A4321")).toEqual({
    origin: "http://127.0.0.1:4321",
  });
  expect(readParams("?origin=https://a.test&type=novel")?.type).toBe("novel");
  expect(readParams("?origin=https://a.test&type=")?.type).toBeNull();
});

test.each([
  "",
  "?origin=javascript:alert(1)",
  "?origin=https://a.test/path",
  "?origin=https://a.test&tab=x",
])("refuses %p", (search) => {
  expect(readParams(search)).toBeNull();
});
