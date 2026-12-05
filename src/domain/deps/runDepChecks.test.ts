import { describe, expect, it } from "vitest";
import {
  buildReviewSummary,
  buildSelectableActions,
  defaultSelectedIds,
  mergeDepChecks,
  shouldShowGate,
  splitSelectedIds,
  statusRank,
} from "@/domain/deps/runDepChecks";
import type { DepCheck, DepCheckResult } from "@/domain/deps/types";

const baseRust: DepCheckResult = {
  checks: [
    {
      id: "xdg_writable",
      label: "App data",
      status: "ok",
      detail: "ok",
      blocking: true,
      installed: true,
    },
    {
      id: "audio_server",
      label: "Audio server",
      status: "warn",
      detail: "missing",
      blocking: false,
      installActionId: "install_audio_server",
      recommended: true,
      requiresAdmin: true,
      installed: false,
    },
    {
      id: "whisper_ready",
      label: "Whisper",
      status: "info",
      detail: "optional",
      blocking: false,
      installActionId: "preload_whisper",
      recommended: false,
      requiresAdmin: false,
      approxBytes: 140_000_000,
      installed: false,
    },
    {
      id: "vosk_optional",
      label: "Vosk",
      status: "info",
      detail: "optional",
      blocking: false,
      installActionId: "install_vosk",
      recommended: false,
      requiresAdmin: false,
      approxBytes: 55_000_000,
      installed: false,
    },
  ],
  distroHint: "linuxmint",
  hasBlockingFail: false,
  canAutoInstall: true,
};

const micOk: DepCheck = {
  id: "mic_devices",
  label: "Microphone",
  status: "ok",
  detail: "1 device",
  blocking: false,
  installed: true,
};

const micMissing: DepCheck = {
  id: "mic_devices",
  label: "Microphone",
  status: "warn",
  detail: "Cannot access microphone: Permission denied",
  installHint: "Use Review & install → Allow microphone access",
  installActionId: "request_microphone",
  blocking: false,
  recommended: true,
  requiresAdmin: false,
  installed: false,
};

describe("mergeDepChecks", () => {
  it("appends mic and recomputes blocking", () => {
    const merged = mergeDepChecks(baseRust, micOk);
    expect(merged.checks.map((c) => c.id)).toContain("mic_devices");
    expect(merged.hasBlockingFail).toBe(false);
  });

  it("flags blocking fail", () => {
    const rust: DepCheckResult = {
      ...baseRust,
      checks: [
        {
          id: "xdg_writable",
          label: "App data",
          status: "fail",
          detail: "nope",
          blocking: true,
          installed: false,
        },
      ],
      hasBlockingFail: true,
    };
    const merged = mergeDepChecks(rust, micOk);
    expect(merged.hasBlockingFail).toBe(true);
  });
});

describe("shouldShowGate", () => {
  it("shows on first run", () => {
    expect(
      shouldShowGate({ dismissed: false, result: null, firstRun: true }),
    ).toBe(true);
  });

  it("hides when dismissed and no blocking fail", () => {
    expect(
      shouldShowGate({
        dismissed: true,
        result: baseRust,
        firstRun: false,
      }),
    ).toBe(false);
  });

  it("shows when blocking fail even if dismissed", () => {
    expect(
      shouldShowGate({
        dismissed: true,
        result: { ...baseRust, hasBlockingFail: true },
        firstRun: false,
      }),
    ).toBe(true);
  });
});

describe("statusRank", () => {
  it("orders fail highest", () => {
    expect(statusRank("fail")).toBeGreaterThan(statusRank("warn"));
    expect(statusRank("warn")).toBeGreaterThan(statusRank("ok"));
  });
});

describe("selectable actions", () => {
  it("defaults recommended packages on, optionals off", () => {
    const actions = buildSelectableActions(mergeDepChecks(baseRust, micOk));
    const selected = defaultSelectedIds(actions);
    expect(selected).toContain("install_audio_server");
    expect(selected).not.toContain("preload_whisper");
    expect(selected).not.toContain("install_vosk");
    expect(selected).not.toContain("request_microphone");
  });

  it("offers microphone when not installed and default-selects it", () => {
    const result = mergeDepChecks(baseRust, micMissing);
    const actions = buildSelectableActions(result);
    expect(actions.map((a) => a.id)).toContain("request_microphone");
    const selected = defaultSelectedIds(actions);
    expect(selected).toContain("request_microphone");
  });

  it("splits privileged vs optional including microphone", () => {
    const split = splitSelectedIds([
      "install_audio_server",
      "preload_whisper",
      "install_vosk",
      "request_microphone",
    ]);
    expect(split.privileged).toEqual(["install_audio_server"]);
    expect(split.optional).toEqual([
      "preload_whisper",
      "install_vosk",
      "request_microphone",
    ]);
  });

  it("builds review summary with mic and download lines", () => {
    const actions = buildSelectableActions(mergeDepChecks(baseRust, micMissing));
    const summary = buildReviewSummary({
      selected: [
        "install_audio_server",
        "install_vosk",
        "request_microphone",
      ],
      actions,
      preview: {
        actionIds: ["install_audio_server"],
        packages: ["pipewire", "pipewire-pulse", "wireplumber"],
        commandDisplay: "/usr/bin/pkexec /usr/bin/apt-get install -y pipewire",
        notes: ["DreamCatcher does not receive or store your password."],
      },
    });
    expect(summary.packages).toContain("pipewire");
    expect(summary.optionalLines.map((l) => l.id)).toEqual([
      "install_vosk",
      "request_microphone",
    ]);
    expect(summary.commandDisplay).toContain("pkexec");
  });
});
