import { useCallback, useSyncExternalStore } from "react";
import type { ValidatedStorageItem } from "./storage";

interface Snapshot<T> {
  value: T;
  loaded: boolean;
}

const caches = new WeakMap<object, Snapshot<unknown>>();

/**
 * Subscribes a component to a validated storage item. Returns the fallback until the stored
 * value is loaded, then re-renders on every change (from any extension context).
 *
 * @example
 * const [settings, setSettings, loaded] = useStorageItem(settingsItem);
 */
export function useStorageItem<T>(
  item: ValidatedStorageItem<T>,
): [value: T, setValue: (value: T) => Promise<void>, loaded: boolean] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const publish = (value: T) => {
        caches.set(item, { value, loaded: true });
        onChange();
      };
      void item.getValue().then(publish);
      return item.watch(publish);
    },
    [item],
  );

  const getSnapshot = useCallback((): Snapshot<T> => {
    let snapshot = caches.get(item) as Snapshot<T> | undefined;
    if (!snapshot) {
      snapshot = { value: item.fallback, loaded: false };
      caches.set(item, snapshot);
    }
    return snapshot;
  }, [item]);

  const { value, loaded } = useSyncExternalStore(subscribe, getSnapshot);
  const setValue = useCallback((next: T) => item.setValue(next), [item]);
  return [value, setValue, loaded];
}
