import { create } from "zustand";

export type ToastKind = "info" | "success" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type Toast = {
  id: string;
  message: string;
  kind: ToastKind;
  action?: ToastAction;
  /** Optional second button (e.g. "Discard" next to "Restore"). */
  secondaryAction?: ToastAction;
  /** Progress bar: 0–1 (determinate) or "busy" (moving bar). */
  progress?: number | "busy";
  /** When the job behind this toast started (elapsed time on the bar). */
  startedAt?: number;
};

export type ToastOptions = {
  action?: ToastAction;
  secondaryAction?: ToastAction;
  ttlMs?: number;
  /**
   * Stable id: a toast already showing with this id is updated in place
   * (message, kind, actions, fresh TTL) instead of stacking a new one —
   * multi-step progress (import) reads as ONE toast that becomes the result.
   */
  id?: string;
  /** Progress bar: 0–1 (determinate) or "busy" (moving bar). */
  progress?: number | "busy";
};

type ToastState = {
  toasts: Toast[];
  push: (message: string, kind?: ToastKind, options?: ToastOptions) => void;
  dismiss: (id: string) => void;
};

/** Pending auto-dismiss timers by toast id (reset when a toast is updated). */
const timers = new Map<string, number>();

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (message, kind = "info", options) => {
    const id = options?.id ?? crypto.randomUUID();
    const next: Toast = {
      id,
      message,
      kind,
      action: options?.action,
      secondaryAction: options?.secondaryAction,
      progress: options?.progress,
    };
    set((s) => {
      const i = s.toasts.findIndex((t) => t.id === id);
      if (i >= 0) {
        const toasts = s.toasts.slice();
        // An updated progress toast keeps its start time (elapsed keeps counting).
        toasts[i] = { ...next, startedAt: s.toasts[i]!.startedAt ?? Date.now() };
        return { toasts };
      }
      return { toasts: [...s.toasts, { ...next, startedAt: Date.now() }].slice(-5) };
    });
    const prev = timers.get(id);
    if (prev !== undefined) window.clearTimeout(prev);
    const ttl =
      options?.ttlMs ??
      (kind === "error" ? 0 : options?.action ? 8000 : 3200);
    if (ttl <= 0) return;
    timers.set(
      id,
      window.setTimeout(() => {
        timers.delete(id);
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, ttl),
    );
  },
  dismiss: (id) => {
    const prev = timers.get(id);
    if (prev !== undefined) window.clearTimeout(prev);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export function toast(
  message: string,
  kind?: ToastKind,
  options?: ToastOptions,
): void {
  useToastStore.getState().push(message, kind, options);
}
