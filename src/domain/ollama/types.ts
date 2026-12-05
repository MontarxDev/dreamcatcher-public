/** DTOs for Ollama setup (mirror Rust camelCase). */

export type OllamaSystemdUnit =
  | "active"
  | "inactive"
  | "failed"
  | "not_found"
  | "unknown";

export type OllamaDetectResult = {
  binaryPath: string | null;
  version: string | null;
  systemdUnit: OllamaSystemdUnit;
  httpUp: boolean;
  baseUrl: string;
  models: string[];
  canElevate: boolean;
  archSupported: boolean;
};

export type OllamaInstallPreview = {
  arch: "amd64" | "arm64" | string;
  tarballUrl: string;
  approxTarballBytes: number;
  cacheDir: string;
  installRootDisplay: string;
  steps: string[];
  commandDisplay: string;
  requiresAdmin: true | boolean;
  notes: string[];
  missingTools: string[];
  /** Bytes already downloaded by an earlier try (reused). */
  savedBytes: number;
};

export type OllamaSetupPhase =
  | "preparing"
  | "downloading"
  | "verifying"
  | "installing"
  | "starting"
  | "complete"
  | "failed"
  | "cancelled";

export type OllamaSetupProgressEvent = {
  phase: OllamaSetupPhase | string;
  message: string;
  bytesReceived?: number;
  bytesTotal?: number;
  percent?: number;
};

export type OllamaInstallCode =
  | "ok"
  | "auth_cancelled"
  | "network"
  | "unsupported_arch"
  | "missing_pkexec"
  | "missing_tar"
  | "missing_zstd"
  | "download_failed"
  | "cancelled"
  | "extract_failed"
  | "unit_failed"
  | "verify_failed"
  | "spawn_failed"
  | "already_installed"
  | "busy"
  | "disk_full"
  | "checksum_failed"
  | string;

export type OllamaInstallOutcome = {
  ok: boolean;
  code: OllamaInstallCode;
  message: string;
};

export type OllamaEnsureOutcome = {
  ok: boolean;
  code: string;
  message: string;
};

export type OllamaCancelOutcome = {
  ok: boolean;
  code: string;
  message: string;
};
