import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button } from "./button";

afterEach(cleanup);

describe("Button", () => {
  test("renders its label and handles clicks", () => {
    const onClick = mock();
    render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test("applies variant classes and merges custom classes", () => {
    render(
      <Button variant="destructive" className="w-full">
        Delete
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button.className).toContain("bg-destructive");
    expect(button.className).toContain("w-full");
  });

  test("renders its child element when asChild is set", () => {
    render(
      <Button asChild>
        <a href="https://example.com">Docs</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Docs" }).getAttribute("data-slot")).toBe("button");
  });
});
