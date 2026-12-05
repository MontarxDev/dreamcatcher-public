import { invoke } from "@tauri-apps/api/core";
import type {
  DepCheck,
  DepCheckResult,
  DepStatus,
  InstallActionId,
  InstallOutcome,
  InstallPreview,
  OptionalAssetActionId,
  PrivilegedInstallActionId,
  ReviewSummary,
  SelectableAction,
} from "@/domain/deps/types";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Merge browser mic probe into Rust results (pure helper for tests). */
export function mergeDepChecks(
  rust: DepCheckResult,
  mic: DepCheck,
): DepCheckResult {
  const withoutMic = rust.checks.filter((c) => c.id !== "mic_devices");
  const checks = [...withoutMic, mic];
  const hasBlockingFail = checks.some(
    (c) => c.blocking && c.status === "fail",
  );
  return {
    ...rust,
    checks,
    hasBlockingFail,
  };
}

export function shouldShowGate(opts: {
  dismissed: boolean;
  result: DepCheckResult | null;
  firstRun: boolean;
}): boolean {
  if (!opts.result) return opts.firstRun;
  if (opts.result.hasBlockingFail) return true;
  if (!opts.dismissed) return true;
  return false;
}

export function statusRank(s: DepStatus): number {
  switch (s) {
    case "fail":
      return 3;
    case "warn":
      return 2;
    case "info":
      return 1;
    default:
      return 0;
  }
}

const KNOWN_ACTION_IDS = new Set<InstallActionId>([
  "install_audio_server",
  "install_alsa_runtime",
  "preload_whisper",
  "install_vosk",
  "request_microphone",
]);

function isDownloadOptional(id: InstallActionId): boolean {
  return id === "preload_whisper" || id === "install_vosk";
}

export function buildSelectableActions(result: DepCheckResult): SelectableAction[] {
  const actions: SelectableAction[] = [];
  for (const c of result.checks) {
    const actionId = c.installActionId as InstallActionId | null | undefined;
    if (!actionId || c.installed) continue;
    if (!KNOWN_ACTION_IDS.has(actionId)) continue;
    const isDownload = isDownloadOptional(actionId);
    const isMic = actionId === "request_microphone";
    actions.push({
      id: actionId,
      label: isMic ? "Check microphone (host audio)" : c.label,
      detail: isMic
        ? "Verify a host microphone is available via PipeWire/Pulse. No administrator access."
        : c.detail,
      requiresAdmin: Boolean(c.requiresAdmin),
      recommended: isMic ? true : Boolean(c.recommended) && !isDownload,
      approxBytes: c.approxBytes ?? undefined,
      defaultChecked: isMic
        ? !c.installed
        : Boolean(c.recommended) && !isDownload && !c.installed,
    });
  }
  // Ensure optional assets always appear even if whisper shows as info
  if (!actions.some((a) => a.id === "preload_whisper")) {
    const whisper = result.checks.find((c) => c.id === "whisper_ready");
    if (whisper && !whisper.installed) {
      actions.push({
        id: "preload_whisper",
        label: "Download speech model (base.en, one time)",
        detail: "One-time ~78 MB download (needs internet once), then dictation works offline. No administrator access.",
        requiresAdmin: false,
        recommended: false,
        approxBytes: 78_000_000,
        defaultChecked: false,
      });
    }
  }
  if (!actions.some((a) => a.id === "install_vosk")) {
    const vosk = result.checks.find((c) => c.id === "vosk_optional");
    if (vosk && !vosk.installed) {
      actions.push({
        id: "install_vosk",
        label: "Install Vosk low-RAM fallback",
        detail: "Optional ~55 MB model + library. No administrator access.",
        requiresAdmin: false,
        recommended: false,
        approxBytes: 55_000_000,
        defaultChecked: false,
      });
    }
  }
  if (!actions.some((a) => a.id === "request_microphone")) {
    const mic = result.checks.find((c) => c.id === "mic_devices");
    if (mic && !mic.installed) {
      actions.push({
        id: "request_microphone",
        label: "Check microphone (host audio)",
        detail:
          "Verify a host microphone is available via PipeWire/Pulse. No administrator access.",
        requiresAdmin: false,
        recommended: true,
        defaultChecked: true,
      });
    }
  }
  return actions;
}

export function defaultSelectedIds(actions: SelectableAction[]): InstallActionId[] {
  return actions.filter((a) => a.defaultChecked).map((a) => a.id);
}

export function splitSelectedIds(selected: InstallActionId[]): {
  privileged: PrivilegedInstallActionId[];
  optional: OptionalAssetActionId[];
} {
  const privileged: PrivilegedInstallActionId[] = [];
  const optional: OptionalAssetActionId[] = [];
  for (const id of selected) {
    if (id === "install_audio_server" || id === "install_alsa_runtime") {
      privileged.push(id);
    } else if (
      id === "preload_whisper" ||
      id === "install_vosk" ||
      id === "request_microphone"
    ) {
      optional.push(id);
    }
  }
  return { privileged, optional };
}

export function buildReviewSummary(opts: {
  selected: InstallActionId[];
  actions: SelectableAction[];
  preview: InstallPreview | null;
}): ReviewSummary {
  const { privileged, optional } = splitSelectedIds(opts.selected);
  const optionalLines = optional.map((id) => {
    const a = opts.actions.find((x) => x.id === id);
    return {
      id,
      label: a?.label ?? id,
      detail: a?.detail ?? "",
      approxBytes: a?.approxBytes,
    };
  });
  return {
    privilegedActionIds: privileged,
    optionalActionIds: optional,
    packages: opts.preview?.packages ?? [],
    commandDisplay: opts.preview?.commandDisplay ?? "",
    notes: opts.preview?.notes ?? [
      "DreamCatcher does not receive or store your password.",
      "No project, story, or settings data will be changed.",
      "Optional model downloads and microphone permission do not need administrator access.",
    ],
    optionalLines,
  };
}

type SttProbeDto = {
  ok: boolean;
  device?: { id: string; name: string; isDefault: boolean } | null;
  deviceCount: number;
  message: string;
};

async function probeMic(): Promise<DepCheck> {
  // Desktop app: host audio via PipeWire/Pulse (not WebKit getUserMedia).
  if (isTauri()) {
    try {
      const probe = await invoke<SttProbeDto>("stt_probe_mic");
      if (probe.ok && probe.deviceCount > 0) {
        return {
          id: "mic_devices",
          label: "Microphone",
          status: "ok",
          detail: probe.message,
          installHint: null,
          blocking: false,
          recommended: true,
          requiresAdmin: false,
          installed: true,
        };
      }
      return {
        id: "mic_devices",
        label: "Microphone",
        status: "warn",
        detail: probe.message,
        installHint:
          "If PipeWire is missing, install audio packages below. A physical mic must still be plugged in.",
        installActionId: "request_microphone",
        blocking: false,
        recommended: true,
        requiresAdmin: false,
        installed: false,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        id: "mic_devices",
        label: "Microphone",
        status: "warn",
        detail: `Cannot probe microphone: ${msg}`,
        installHint:
          "sudo apt update && sudo apt install -y pipewire pipewire-pulse wireplumber",
        installActionId: "request_microphone",
        blocking: false,
        recommended: true,
        requiresAdmin: false,
        installed: false,
      };
    }
  }

  // Browser preview fallback
  if (!navigator.mediaDevices?.enumerateDevices) {
    return {
      id: "mic_devices",
      label: "Microphone",
      status: "warn",
      detail: "Microphone APIs unavailable in this environment.",
      installHint:
        "Use the desktop app (AppImage or .deb). Check PipeWire and privacy permissions.",
      installActionId: "request_microphone",
      blocking: false,
      recommended: true,
      requiresAdmin: false,
      installed: false,
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput");
    if (mics.length === 0) {
      return {
        id: "mic_devices",
        label: "Microphone",
        status: "warn",
        detail: "No microphones found after permission grant.",
        installHint:
          "Plug in a mic or check Settings → Sound. Then retry this check.",
        installActionId: "request_microphone",
        blocking: false,
        recommended: true,
        requiresAdmin: false,
        installed: false,
      };
    }
    return {
      id: "mic_devices",
      label: "Microphone",
      status: "ok",
      detail: `${mics.length} input device(s) available.`,
      installHint: null,
      blocking: false,
      recommended: true,
      requiresAdmin: false,
      installed: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      id: "mic_devices",
      label: "Microphone",
      status: "warn",
      detail: `Cannot access microphone: ${msg}`,
      installHint:
        "Use the desktop AppImage/.deb for host mic access, or enable mic in the browser.",
      installActionId: "request_microphone",
      blocking: false,
      recommended: true,
      requiresAdmin: false,
      installed: false,
    };
  }
}

/** Confirm host mic is available (guided installer; not WebKit getUserMedia). */
export async function requestMicrophoneAccess(): Promise<void> {
  if (isTauri()) {
    const probe = await invoke<SttProbeDto>("stt_probe_mic");
    if (!probe.ok || probe.deviceCount === 0) {
      throw new Error(
        probe.message ||
          "No microphones found. Install PipeWire and check Settings → Sound.",
      );
    }
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Microphone APIs unavailable. Use the desktop AppImage or .deb.",
    );
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((t) => t.stop());
  const devices = await navigator.mediaDevices.enumerateDevices();
  const mics = devices.filter((d) => d.kind === "audioinput");
  if (mics.length === 0) {
    throw new Error(
      "Permission granted, but no microphones were found. Check Settings → Sound.",
    );
  }
}

function browserOnlyFallback(): DepCheckResult {
  return {
    checks: [
      {
        id: "xdg_writable",
        label: "App data folder",
        status: "info",
        detail:
          "Browser preview uses localStorage; full checks need the desktop app.",
        installHint: null,
        blocking: false,
        installed: true,
      },
    ],
    distroHint: "browser",
    hasBlockingFail: false,
    canAutoInstall: false,
    debianFamily: false,
  };
}

export async function runDepChecks(): Promise<DepCheckResult> {
  const mic = await probeMic();
  if (!isTauri()) {
    return mergeDepChecks(browserOnlyFallback(), mic);
  }
  const rust = await invoke<DepCheckResult>("deps_check");
  return mergeDepChecks(rust, mic);
}

export async function depsInstallPreview(
  actionIds: PrivilegedInstallActionId[],
): Promise<InstallPreview> {
  return invoke("deps_install_preview", { args: { actionIds } });
}

export async function depsInstallPackages(
  actionIds: PrivilegedInstallActionId[],
): Promise<InstallOutcome> {
  return invoke("deps_install_packages", { args: { actionIds } });
}

export function formatBytes(n?: number): string {
  if (!n || n <= 0) return "";
  if (n >= 1_000_000_000) return `~${(n / 1_000_000_000).toFixed(1)} GB`;
  if (n >= 1_000_000) return `~${Math.round(n / 1_000_000)} MB`;
  return `~${Math.round(n / 1000)} KB`;
}
