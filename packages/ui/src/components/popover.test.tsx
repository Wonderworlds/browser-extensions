import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

afterEach(cleanup);

test("Popover opens from its trigger, and Escape closes it", () => {
  render(
    <Popover>
      <PopoverTrigger>State</PopoverTrigger>
      <PopoverContent aria-label="Filter by state">Reading</PopoverContent>
    </Popover>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "State" }));
  const dialog = screen.getByRole("dialog", { name: "Filter by state" });
  expect(dialog.textContent).toBe("Reading");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});
