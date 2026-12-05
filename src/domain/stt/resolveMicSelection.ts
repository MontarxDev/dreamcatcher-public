import type { SttInputDevice } from "@/domain/stt/types";

export type MicSelectionResult = {
  devices: SttInputDevice[];
  selectedId: string;
  note: string | null;
  hasMic: boolean;
  /** True when saved id was replaced because it disappeared. */
  fellBack: boolean;
};

/**
 * Pick which mic id to keep after a refresh.
 * - Keep saved id if still present.
 * - Else prefer system default, then first device.
 * - Clear selection when none available.
 */
export function resolveMicSelection(
  devices: SttInputDevice[],
  savedId: string,
): MicSelectionResult {
  if (devices.length === 0) {
    return {
      devices,
      selectedId: "",
      note:
        "No microphone detected. Plug in a mic or check Settings → Sound. Installing PipeWire cannot create a physical microphone.",
      hasMic: false,
      fellBack: Boolean(savedId),
    };
  }

  const stillThere = savedId
    ? devices.find((d) => d.id === savedId)
    : undefined;
  if (stillThere) {
    return {
      devices,
      selectedId: stillThere.id,
      note: null,
      hasMic: true,
      fellBack: false,
    };
  }

  const preferred =
    devices.find((d) => d.isDefault) ?? devices[0]!;
  const fellBack = Boolean(savedId);
  return {
    devices,
    selectedId: preferred.id,
    note: fellBack
      ? `Previous microphone is gone. Using “${preferred.name}”${preferred.isDefault ? " (system default)" : ""}.`
      : null,
    hasMic: true,
    fellBack,
  };
}

export function selectedMicLabel(
  devices: SttInputDevice[],
  selectedId: string,
): string | null {
  if (!selectedId) return null;
  const d = devices.find((x) => x.id === selectedId);
  if (!d) return null;
  return d.isDefault ? `${d.name} (default)` : d.name;
}
