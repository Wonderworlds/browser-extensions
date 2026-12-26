import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { Progress } from "./progress";

afterEach(cleanup);

test("Progress keeps its value between 0 and 100", () => {
  render(<Progress value={140} aria-label="Read" />);
  expect(screen.getByRole("progressbar", { name: "Read" }).getAttribute("aria-valuenow")).toBe(
    "100",
  );
});
