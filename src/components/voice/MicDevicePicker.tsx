import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { listMicDevices } from "@/domain/stt/capture";
import {
  resolveMicSelection,
  selectedMicLabel,
} from "@/domain/stt/resolveMicSelection";
import type { SttInputDevice } from "@/domain/stt/types";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settingsStore";

export type MicDevicePickerProps = {
  /** compact = dependency gate; full = Voice settings */
  variant?: "compact" | "full";
  className?: string;
  onAvailabilityChange?: (hasMic: boolean) => void;
  onDevicesChange?: (devices: SttInputDevice[]) => void;
};

export function MicDevicePicker({
  variant = "full",
  className,
  onAvailabilityChange,
  onDevicesChange,
}: MicDevicePickerProps) {
  const sttDeviceId = useSettingsStore((s) => s.sttDeviceId);
  const setSttDeviceId = useSettingsStore((s) => s.setSttDeviceId);
  const [devices, setDevices] = useState<SttInputDevice[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasMic, setHasMic] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMicDevices();
      const saved = useSettingsStore.getState().sttDeviceId;
      const resolved = resolveMicSelection(list, saved);
      setDevices(resolved.devices);
      setHasMic(resolved.hasMic);
      setNote(resolved.note);
      if (resolved.selectedId !== saved) {
        setSttDeviceId(resolved.selectedId);
      }
      onAvailabilityChange?.(resolved.hasMic);
      onDevicesChange?.(resolved.devices);
    } catch (err) {
      setDevices([]);
      setHasMic(false);
      setNote(null);
      setError(
        err instanceof Error
          ? err.message
          : "Could not list microphones. Is PipeWire/PulseAudio running?",
      );
      setSttDeviceId("");
      onAvailabilityChange?.(false);
      onDevicesChange?.([]);
    } finally {
      setLoading(false);
    }
  }, [onAvailabilityChange, onDevicesChange, setSttDeviceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectedLabel = selectedMicLabel(devices, sttDeviceId);
  const compact = variant === "compact";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "font-medium text-[var(--dc-ink-muted)]",
            compact ? "text-xs" : "text-xs",
          )}
        >
          Microphone
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? "…" : "Refresh"}
        </Button>
      </div>

      <select
        className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 text-sm disabled:opacity-60"
        value={sttDeviceId}
        disabled={!hasMic || loading}
        onChange={(e) => setSttDeviceId(e.target.value)}
        aria-label="Microphone device"
      >
        {!hasMic && <option value="">No microphone detected</option>}
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
            {d.isDefault ? " (default)" : ""}
          </option>
        ))}
      </select>

      {!hasMic && !error && (
        <p className="rounded-lg bg-[var(--dc-warn-bg)] px-2.5 py-2 text-xs text-[var(--dc-warn-fg)]">
          <span className="font-medium">No microphone detected.</span> Plug in a
          mic or check Settings → Sound. Installing audio packages cannot create
          a physical microphone.
        </p>
      )}
      {error && (
        <p className="rounded-lg bg-[var(--dc-warn-bg)] px-2.5 py-2 text-xs text-[var(--dc-warn-fg)]">
          {error}
        </p>
      )}
      {note && hasMic && (
        <p className="text-xs text-[var(--dc-ink-muted)]">{note}</p>
      )}
      {compact && hasMic && selectedLabel && (
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Selected: {selectedLabel}
        </p>
      )}
    </div>
  );
}
