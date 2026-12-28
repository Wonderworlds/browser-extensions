import { originSchema } from "@/lib/model";
import { z } from "@/lib/zod";

const paramsSchema = z.object({
  origin: originSchema,
  /** Site whose new address this is. */
  site: z.string().min(1).max(200).optional(),
  /** Type of the works added from the site; null (empty in the address): asked each time. */
  type: z.string().max(200).nullable().optional(),
  /** Tab where the site was asked for; none from the options page. */
  tab: z.coerce.number().int().nonnegative().optional(),
});
export type GrantParams = z.infer<typeof paramsSchema>;

/** Parameters of the window's address, null when they are not valid. */
export function readParams(search: string): GrantParams | null {
  const query = new URLSearchParams(search);
  const result = paramsSchema.safeParse({
    origin: query.get("origin"),
    site: query.get("site") ?? undefined,
    type: query.has("type") ? query.get("type") || null : undefined,
    tab: query.get("tab") ?? undefined,
  });
  return result.success ? result.data : null;
}
