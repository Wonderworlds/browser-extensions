import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RadioGroup, RadioGroupItem } from "./radio-group";

afterEach(cleanup);

test("RadioGroup selects one item at a time", () => {
  const onValueChange = mock();
  render(
    <RadioGroup defaultValue="a" onValueChange={onValueChange}>
      <RadioGroupItem value="a" aria-label="A" />
      <RadioGroupItem value="b" aria-label="B" />
    </RadioGroup>,
  );
  fireEvent.click(screen.getByRole("radio", { name: "B" }));
  expect(onValueChange).toHaveBeenCalledWith("b");
  expect(screen.getByRole("radio", { name: "A" }).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByRole("radio", { name: "B" }).getAttribute("aria-checked")).toBe("true");
});
