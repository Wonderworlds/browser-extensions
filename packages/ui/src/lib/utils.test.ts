import { expect, test } from "bun:test";
import { cn } from "./utils";

test("cn merges conflicting Tailwind classes, last one wins", () => {
  expect(cn("px-2 py-1", false && "hidden", "px-4")).toBe("py-1 px-4");
});
