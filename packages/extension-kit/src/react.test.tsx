import { afterEach, expect, test } from "bun:test";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { z } from "zod";
import { useStorageItem } from "./react";
import { defineValidatedItem } from "./storage";

const item = defineValidatedItem("local:counter", { schema: z.number(), fallback: 0 });

function Counter() {
  const [count, , loaded] = useStorageItem(item);
  return <output>{loaded ? count : "loading"}</output>;
}

afterEach(cleanup);

test("useStorageItem loads, then follows changes", async () => {
  await item.setValue(5);
  render(<Counter />);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("5"));
  await act(() => item.setValue(6));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("6"));
});
