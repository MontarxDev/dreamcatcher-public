import { describe, expect, it } from "vitest";
import {
  closeAllOverlays,
  closePeerOverlays,
  registerOverlayCloser,
  type OverlayId,
} from "@/stores/overlayExclusive";

describe("closePeerOverlays", () => {
  it("closes every registered overlay except the one being opened", () => {
    const closed: OverlayId[] = [];
    const ids: OverlayId[] = ["settings", "bible", "worldMap"];
    for (const id of ids) {
      registerOverlayCloser(id, () => closed.push(id));
    }
    closePeerOverlays("bible");
    expect([...closed].sort()).toEqual(["settings", "worldMap"]);
    closed.length = 0;
    closeAllOverlays();
    expect([...closed].sort()).toEqual(["bible", "settings", "worldMap"]);
  });
});
