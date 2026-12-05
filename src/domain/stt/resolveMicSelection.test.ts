import { describe, expect, it } from "vitest";
import {
  resolveMicSelection,
  selectedMicLabel,
} from "@/domain/stt/resolveMicSelection";
import type { SttInputDevice } from "@/domain/stt/types";

const devices: SttInputDevice[] = [
  { id: "usb-mic", name: "USB Headset", isDefault: false },
  { id: "builtin", name: "Built-in", isDefault: true },
];

describe("resolveMicSelection", () => {
  it("keeps saved device when still present", () => {
    const r = resolveMicSelection(devices, "usb-mic");
    expect(r.selectedId).toBe("usb-mic");
    expect(r.hasMic).toBe(true);
    expect(r.fellBack).toBe(false);
    expect(r.note).toBeNull();
  });

  it("falls back to default when saved device missing", () => {
    const r = resolveMicSelection(devices, "gone");
    expect(r.selectedId).toBe("builtin");
    expect(r.fellBack).toBe(true);
    expect(r.note).toMatch(/Previous microphone is gone/);
    expect(r.note).toMatch(/Built-in/);
  });

  it("picks default when no saved id", () => {
    const r = resolveMicSelection(devices, "");
    expect(r.selectedId).toBe("builtin");
    expect(r.fellBack).toBe(false);
  });

  it("reports no mic and clears selection", () => {
    const r = resolveMicSelection([], "usb-mic");
    expect(r.selectedId).toBe("");
    expect(r.hasMic).toBe(false);
    expect(r.fellBack).toBe(true);
    expect(r.note).toMatch(/No microphone detected/);
  });
});

describe("selectedMicLabel", () => {
  it("marks default", () => {
    expect(selectedMicLabel(devices, "builtin")).toBe("Built-in (default)");
    expect(selectedMicLabel(devices, "usb-mic")).toBe("USB Headset");
    expect(selectedMicLabel(devices, "x")).toBeNull();
  });
});
