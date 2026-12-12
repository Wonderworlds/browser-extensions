import { defineMessaging } from "@repo/extension-kit/messaging";
import { z } from "zod";

/** The only contract between contexts: every message is declared and validated here. */
export const messaging = defineMessaging({
  incrementClicks: {
    input: z.object({ by: z.number().int().min(1).max(10) }),
    output: z.number().int().nonnegative(),
  },
  resetClicks: { input: z.undefined(), output: z.literal(0) },
});
