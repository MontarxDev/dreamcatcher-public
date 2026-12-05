import { create } from "zustand";
import { isSafeImageSrc } from "@/domain/security/urlAllowlist";

export type LightboxActions = {
  imageId: string;
  isPrimary?: boolean;
  onSetMain?: () => void;
  onUnlink?: () => void;
  onRemove?: () => void;
  /** Refine with user feedback; parent supplies prompt plumbing. */
  onRefine?: (feedback: string) => Promise<void>;
  canRefine?: boolean;
};

type LightboxState = {
  open: boolean;
  src: string | null;
  title: string | null;
  actions: LightboxActions | null;
  show: (src: string, title?: string, actions?: LightboxActions) => void;
  hide: () => void;
};

export const useLightboxStore = create<LightboxState>((set) => ({
  open: false,
  src: null,
  title: null,
  actions: null,
  show: (src, title, actions) => {
    if (!isSafeImageSrc(src)) {
      // Refuse remote/file/javascript URLs — no network fetch from lightbox.
      set({ open: false, src: null, title: null, actions: null });
      return;
    }
    set({
      open: true,
      src,
      title: title ?? null,
      actions: actions ?? null,
    });
  },
  hide: () =>
    set({ open: false, src: null, title: null, actions: null }),
}));
