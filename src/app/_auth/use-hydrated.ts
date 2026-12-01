import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * False in the server render and until React has hydrated. Forms that post
 * credentials stay disabled until then, so a click can't submit them natively.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}
