import { config, z } from "zod";

/**
 * Without this, zod tries `new Function` when a schema is created: refused by the policy of the
 * extension pages and of many sites, it writes an error in the console of the page being read.
 * Always import `z` from here, never from "zod".
 */
config({ jitless: true });

export { z };
