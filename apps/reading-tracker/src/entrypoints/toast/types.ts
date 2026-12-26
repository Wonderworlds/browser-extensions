import type { Toast, ToastKind } from "@/lib/tab-state";

export interface ToastProps<K extends ToastKind> {
  toast: Extract<Toast, { kind: K }>;
}
