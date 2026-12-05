import { create } from "zustand";
import { closePeerOverlays, registerOverlayCloser } from "@/stores/overlayExclusive";

type PovState = {
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
};

export const usePovStore = create<PovState>((set) => ({
  panelOpen: false,
  setPanelOpen: (open) => {
    if (open) closePeerOverlays("pov");
    set({ panelOpen: open });
  },
}));

registerOverlayCloser("pov", () => usePovStore.setState({ panelOpen: false }));
