export type DepStatus = "ok" | "warn" | "fail" | "info";

export type PrivilegedInstallActionId =
  | "install_audio_server"
  | "install_alsa_runtime";

export type OptionalAssetActionId =
  | "preload_whisper"
  | "install_vosk"
  | "request_microphone";

export type InstallActionId = PrivilegedInstallActionId | OptionalAssetActionId;

export type DepCheck = {
  id: string;
  label: string;
  status: DepStatus;
  detail: string;
  installHint?: string | null;
  blocking: boolean;
  installActionId?: string | null;
  recommended?: boolean;
  requiresAdmin?: boolean;
  approxBytes?: number | null;
  installed?: boolean;
};

export type DepCheckResult = {
  checks: DepCheck[];
  distroHint: string;
  hasBlockingFail: boolean;
  canAutoInstall?: boolean;
  pkexecPresent?: boolean;
  aptGetPresent?: boolean;
  debianFamily?: boolean;
};

export type InstallPreview = {
  actionIds: string[];
  packages: string[];
  commandDisplay: string;
  notes: string[];
};

export type InstallOutcome = {
  ok: boolean;
  code: string;
  message: string;
  packages: string[];
};

export type InstallActionState =
  | "pending"
  | "authorizing"
  | "installing"
  | "downloading"
  | "complete"
  | "failed";

export type SelectableAction = {
  id: InstallActionId;
  label: string;
  detail: string;
  requiresAdmin: boolean;
  recommended: boolean;
  approxBytes?: number;
  defaultChecked: boolean;
};

export type ReviewSummary = {
  privilegedActionIds: PrivilegedInstallActionId[];
  optionalActionIds: OptionalAssetActionId[];
  packages: string[];
  commandDisplay: string;
  notes: string[];
  optionalLines: Array<{
    id: OptionalAssetActionId;
    label: string;
    detail: string;
    approxBytes?: number;
  }>;
};
