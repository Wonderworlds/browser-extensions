import { type StorageItemKey, storage, type WxtStorageItem } from "wxt/utils/storage";
import type { z } from "zod";
import { createLogger } from "./logger";

const log = createLogger("storage");

export interface ValidatedItemOptions<S extends z.ZodType> {
  /** Schema of the current version of the value. */
  schema: S;
  /** Value returned when nothing is stored or the stored value is invalid. */
  fallback: z.output<S>;
  /** Current schema version; bump it and add a migration whenever the shape changes. */
  version?: number;
  /** `migrations[n]` converts a version `n - 1` value into a version `n` value. */
  migrations?: Record<number, (previous: unknown) => unknown>;
}

/**
 * Parses `value` with `schema`, returning `fallback` (and logging) when it does not match.
 * Stored data can be stale, hand-edited or written by an older version: never trust it.
 */
export function parseOrFallback<S extends z.ZodType>(
  schema: S,
  value: unknown,
  fallback: z.output<S>,
  key = "value",
): z.output<S> {
  if (value === null || value === undefined) {
    return fallback;
  }
  const result = schema.safeParse(value);
  if (result.success) {
    return result.data;
  }
  log.warn(`Invalid stored ${key}, using fallback`, result.error.issues);
  return fallback;
}

export interface ValidatedStorageItem<T> {
  readonly key: StorageItemKey;
  readonly fallback: T;
  getValue(): Promise<T>;
  setValue(value: T): Promise<void>;
  removeValue(): Promise<void>;
  /** Calls `callback` with the validated value each time it changes. Returns an unsubscribe function. */
  watch(callback: (value: T) => void): () => void;
  /** The underlying WXT item, for advanced use (metadata, migrate()). */
  readonly raw: WxtStorageItem<unknown, Record<string, unknown>>;
}

/**
 * Declares a storage item whose value is validated on every read and write.
 *
 * @example
 * export const settings = defineValidatedItem("sync:settings", {
 *   schema: z.object({ enabled: z.boolean() }),
 *   fallback: { enabled: true },
 * });
 */
export function defineValidatedItem<S extends z.ZodType>(
  key: StorageItemKey,
  { schema, fallback, version, migrations }: ValidatedItemOptions<S>,
): ValidatedStorageItem<z.output<S>> {
  const raw = storage.defineItem<unknown>(key, {
    fallback,
    ...(version === undefined ? {} : { version }),
    ...(migrations === undefined ? {} : { migrations }),
  });
  const parse = (value: unknown) => parseOrFallback(schema, value, fallback, key);

  return {
    key,
    fallback,
    raw,
    getValue: async () => parse(await raw.getValue()),
    setValue: async (value) => raw.setValue(schema.parse(value)),
    removeValue: () => raw.removeValue(),
    watch: (callback) => raw.watch((value) => callback(parse(value))),
  };
}
