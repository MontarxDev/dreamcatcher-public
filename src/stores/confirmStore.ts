import { create } from "zustand";

export type ConfirmMode = "soft" | "permanent" | "generic";

export type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel?: string;
  /** Default "Cancel". */
  cancelLabel?: string;
  /** Primary (non-destructive) confirm button instead of the red one. */
  neutral?: boolean;
  mode?: ConfirmMode;
  /** Resolves true if confirmed, false if cancelled. */
  resolve: (ok: boolean) => void;
};

type ConfirmState = {
  request: ConfirmRequest | null;
  ask: (input: {
    title: string;
    description: string;
    confirmLabel?: string;
    cancelLabel?: string;
    neutral?: boolean;
    mode?: ConfirmMode;
  }) => Promise<boolean>;
  respond: (ok: boolean) => void;
};

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  ask: ({ title, description, confirmLabel, cancelLabel, neutral, mode }) =>
    new Promise<boolean>((resolve) => {
      const existing = get().request;
      if (existing) {
        existing.resolve(false);
      }
      set({
        request: {
          title,
          description,
          confirmLabel,
          cancelLabel,
          neutral,
          mode: mode ?? "generic",
          resolve,
        },
      });
    }),
  respond: (ok) => {
    const req = get().request;
    if (!req) return;
    set({ request: null });
    req.resolve(ok);
  },
}));

/** Soft-delete confirm copy helper. */
export function softDeleteCopy(name: string): {
  title: string;
  description: string;
  confirmLabel: string;
  mode: ConfirmMode;
} {
  return {
    title: `Move “${name}” to the Recycling Bin?`,
    description: "You can restore it later from the Recycling Bin.",
    confirmLabel: "Move to Bin",
    mode: "soft",
  };
}

export async function requestConfirm(input: {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  neutral?: boolean;
  mode?: ConfirmMode;
}): Promise<boolean> {
  return useConfirmStore.getState().ask(input);
}
