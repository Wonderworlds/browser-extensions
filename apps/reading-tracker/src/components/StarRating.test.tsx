import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StarRating, useRatingDraft } from "./StarRating";

afterEach(cleanup);

function Rated({ saved, kept }: { saved: number | null; kept: (number | null)[] }) {
  const slider = useRatingDraft(saved, (rating) => {
    kept.push(rating);
  });
  return <StarRating {...slider} label="Ma note" />;
}

/** Stars from 100 to 200: ten pixels are half a star. */
function show(saved: number | null) {
  const kept: (number | null)[] = [];
  render(<Rated saved={saved} kept={kept} />);
  const input = screen.getByRole<HTMLInputElement>("slider", { name: "Ma note" });
  const track = input.parentElement as HTMLElement;
  spyOn(track, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 100, 36));
  track.setPointerCapture = () => {};
  const point = (type: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel", x: number) =>
    fireEvent[type](track, { clientX: x, button: 0, pointerId: 1 });
  return { kept, input, point, shown: () => input.getAttribute("aria-valuetext") };
}

test("follows the pointer by half stars, and saves once released", () => {
  const { kept, point, shown } = show(null);
  point("pointerMove", 150);
  expect(shown()).toBe("Pas de note");
  point("pointerDown", 101);
  expect(shown()).toBe("0,5 sur 5");
  point("pointerMove", 145);
  expect(shown()).toBe("2,5 sur 5");
  point("pointerMove", 900);
  expect(shown()).toBe("5 sur 5");
  point("pointerMove", 172);
  expect(kept).toEqual([]);
  point("pointerUp", 172);
  expect(kept).toEqual([4]);
});

test("the left end removes the rating; a click on the current one keeps it", () => {
  const { kept, point, shown } = show(3);
  point("pointerDown", 158);
  point("pointerUp", 158);
  expect(kept).toEqual([]);
  point("pointerDown", 158);
  point("pointerMove", 90);
  expect(shown()).toBe("Pas de note");
  point("pointerUp", 90);
  expect(kept).toEqual([null]);
});

test("a gesture taken by the browser changes nothing", () => {
  const { kept, point, shown } = show(3);
  point("pointerDown", 195);
  point("pointerCancel", 195);
  expect(shown()).toBe("3 sur 5");
  expect(kept).toEqual([]);
});

test("the keyboard moves by half a star and saves when the key is released", () => {
  const { kept, input } = show(3);
  expect([input.min, input.max, input.step]).toEqual(["0", "5", "0.5"]);
  fireEvent.change(input, { target: { value: "3.5" } });
  fireEvent.change(input, { target: { value: "4" } });
  expect(kept).toEqual([]);
  fireEvent.keyUp(input, { key: "ArrowRight" });
  fireEvent.blur(input);
  expect(kept).toEqual([4]);
  fireEvent.keyDown(input, { key: "Delete" });
  fireEvent.keyUp(input, { key: "Delete" });
  expect(kept).toEqual([4, null]);
});
