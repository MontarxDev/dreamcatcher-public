import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEPS_LOG_PATH_HINT,
  depsAppendLog,
  formatErrDetails,
} from "@/domain/deps/installLog";
import {
  buildReviewSummary,
  buildSelectableActions,
  defaultSelectedIds,
  depsInstallPackages,
  depsInstallPreview,
  requestMicrophoneAccess,
  runDepChecks,
  splitSelectedIds,
} from "@/domain/deps/runDepChecks";
import type {
  DepCheckResult,
  InstallActionId,
  InstallActionState,
  InstallOutcome,
  InstallPreview,
  ReviewSummary,
  SelectableAction,
} from "@/domain/deps/types";
import { sttDownloadModel } from "@/domain/stt/sttClient";
import { downloadWhisperModel } from "@/domain/stt/whisperModelStore";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

export type GateStep = "checks" | "review" | "progress" | "done";

type DepsState = {
  open: boolean;
  checking: boolean;
  result: DepCheckResult | null;
  error?: string;
  dismissed: boolean;
  lastCheckedAt?: string;
  everChecked: boolean;
  step: GateStep;
  actions: SelectableAction[];
  selected: InstallActionId[];
  preview: InstallPreview | null;
  review: ReviewSummary | null;
  actionStates: Partial<Record<InstallActionId, InstallActionState>>;
  installMessage?: string;
  installDetails: string[];
  installing: boolean;
  setOpen: (open: boolean) => void;
  dismiss: () => void;
  refresh: () => Promise<void>;
  openGateIfNeeded: () => Promise<void>;
  openAndRefresh: () => Promise<void>;
  toggleSelected: (id: InstallActionId) => void;
  goReview: () => Promise<void>;
  goBackToChecks: () => void;
  runInstall: () => Promise<void>;
  retryFailedDownloads: () => Promise<void>;
};

async function runNonPrivileged(
  ids: InstallActionId[],
  setState: (id: InstallActionId, state: InstallActionState) => void,
  pushDetails: (lines: string[]) => void,
): Promise<{ failed: InstallActionId[]; errors: string[] }> {
  const failed: InstallActionId[] = [];
  const errors: string[] = [];
  for (const id of ids) {
    if (
      id !== "preload_whisper" &&
      id !== "install_vosk" &&
      id !== "request_microphone"
    ) {
      continue;
    }
    if (id === "request_microphone") {
      setState(id, "authorizing");
      await depsAppendLog(["mic:request_start"]);
      try {
        await requestMicrophoneAccess();
        setState(id, "complete");
        await depsAppendLog(["mic:request_ok"]);
        pushDetails(["mic: ok"]);
      } catch (err) {
        setState(id, "failed");
        failed.push(id);
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${id}: ${msg}`);
        const detail = [`mic:fail`, ...formatErrDetails(err)];
        pushDetails(detail);
        await depsAppendLog(detail);
      }
      continue;
    }
    setState(id, "downloading");
    await depsAppendLog([`${id}:download_start`]);
    try {
      if (id === "preload_whisper") {
        // The only online step in voice: explicit, one time, user-requested.
        await downloadWhisperModel("base.en");
      } else {
        await sttDownloadModel("vosk-small-en");
        await sttDownloadModel("vosk-lib-linux");
      }
      setState(id, "complete");
      await depsAppendLog([`${id}:download_ok`]);
      pushDetails([`${id}: ok`]);
    } catch (err) {
      setState(id, "failed");
      failed.push(id);
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${id}: ${msg}`);
      const detail = [`${id}:fail`, ...formatErrDetails(err)];
      pushDetails(detail);
      await depsAppendLog(detail);
    }
  }
  return { failed, errors };
}

export const useDepsStore = create<DepsState>()(
  persist(
    (set, get) => ({
      open: false,
      checking: false,
      result: null,
      dismissed: false,
      everChecked: false,
      step: "checks",
      actions: [],
      selected: [],
      preview: null,
      review: null,
      actionStates: {},
      installDetails: [],
      installing: false,
      setOpen: (open) => set({ open }),
      dismiss: () =>
        set({
          open: false,
          dismissed: true,
          step: "checks",
          installing: false,
          installMessage: undefined,
          installDetails: [],
        }),
      refresh: async () => {
        set({ checking: true, error: undefined });
        try {
          const result = await runDepChecks();
          const actions = buildSelectableActions(result);
          const selected = defaultSelectedIds(actions);
          set({
            checking: false,
            result,
            actions,
            selected,
            lastCheckedAt: new Date().toISOString(),
            everChecked: true,
          });
        } catch (err) {
          set({
            checking: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },
      openGateIfNeeded: async () => {
        // Refresh in the background. The check opens from the footer, not over the first page.
        await get().refresh();
      },
      openAndRefresh: async () => {
        closePeerOverlays("deps");
        set({ open: true, step: "checks" });
        await get().refresh();
      },
      toggleSelected: (id) => {
        const selected = get().selected;
        if (selected.includes(id)) {
          set({ selected: selected.filter((x) => x !== id) });
        } else {
          set({ selected: [...selected, id] });
        }
      },
      goReview: async () => {
        const { selected, actions, result } = get();
        if (selected.length === 0) {
          set({ error: "Select at least one item to install." });
          return;
        }
        const { privileged } = splitSelectedIds(selected);
        let preview: InstallPreview | null = null;
        if (privileged.length > 0) {
          if (!result?.canAutoInstall) {
            set({
              error:
                "Automatic package install is unavailable. Copy the apt command from the check list, or install PolicyKit/apt.",
            });
            return;
          }
          try {
            preview = await depsInstallPreview(privileged);
          } catch (err) {
            set({
              error: err instanceof Error ? err.message : String(err),
            });
            return;
          }
        }
        const review = buildReviewSummary({ selected, actions, preview });
        set({
          preview,
          review,
          step: "review",
          error: undefined,
          installMessage: undefined,
          installDetails: [],
        });
      },
      goBackToChecks: () =>
        set({
          step: "checks",
          installMessage: undefined,
          installDetails: [],
          error: undefined,
        }),
      runInstall: async () => {
        const { selected, review } = get();
        if (!review) return;
        const details: string[] = [];
        const pushDetails = (lines: string[]) => {
          details.push(...lines);
          set({ installDetails: [...details] });
        };

        set({
          step: "progress",
          installing: true,
          error: undefined,
          installMessage: undefined,
          installDetails: [],
          actionStates: Object.fromEntries(
            selected.map((id) => [id, "pending" as InstallActionState]),
          ),
        });

        const setAction = (id: InstallActionId, state: InstallActionState) => {
          set((s) => ({
            actionStates: { ...s.actionStates, [id]: state },
          }));
        };

        const { privileged, optional } = splitSelectedIds(selected);
        await depsAppendLog([
          `install:start selected=${selected.join(",")}`,
          `install:privileged=${privileged.join(",") || "(none)"}`,
          `install:optional=${optional.join(",") || "(none)"}`,
        ]);

        let packagesInstalled = false;
        if (privileged.length > 0) {
          for (const id of privileged) setAction(id, "authorizing");
          let outcome: InstallOutcome;
          try {
            for (const id of privileged) setAction(id, "installing");
            pushDetails(["packages: starting PolicyKit apt update + install"]);
            outcome = await depsInstallPackages(privileged);
            pushDetails([
              `packages: ok=${outcome.ok} code=${outcome.code}`,
              `packages: ${outcome.message}`,
            ]);
            await depsAppendLog([
              `packages:ok=${outcome.ok}`,
              `packages:code=${outcome.code}`,
              `packages:message=${outcome.message}`,
            ]);
          } catch (err) {
            for (const id of privileged) setAction(id, "failed");
            const detail = ["packages:spawn_fail", ...formatErrDetails(err)];
            pushDetails(detail);
            await depsAppendLog(detail);
            set({
              installing: false,
              step: "review",
              error: err instanceof Error ? err.message : String(err),
              installMessage: "Package install failed to start.",
              installDetails: details,
            });
            return;
          }
          if (!outcome.ok) {
            for (const id of privileged) setAction(id, "failed");
            set({
              installing: false,
              step: outcome.code === "auth_cancelled" ? "review" : "done",
              installMessage: outcome.message,
              error: outcome.message,
              installDetails: [
                ...details,
                `Log: ${DEPS_LOG_PATH_HINT}`,
              ],
            });
            return;
          }
          for (const id of privileged) setAction(id, "complete");
          packagesInstalled = true;
        }

        const { failed, errors } = await runNonPrivileged(
          optional,
          setAction,
          pushDetails,
        );
        await get().refresh();

        if (failed.length > 0) {
          const micFailed = failed.includes("request_microphone");
          const whisperOk =
            optional.includes("preload_whisper") &&
            !failed.includes("preload_whisper");
          const pkgNote = packagesInstalled
            ? "Packages installed"
            : privileged.length > 0
              ? "Packages step finished"
              : "No packages were installed";
          const parts: string[] = [pkgNote];
          if (whisperOk) parts.push("Whisper model OK");
          if (micFailed) parts.push("microphone check failed");
          const headline =
            failed.length === 1 && micFailed && whisperOk
              ? `Whisper OK; microphone check failed:\n${errors.join("\n")}`
              : `${parts.join("; ")}:\n${errors.join("\n")}`;
          set({
            installing: false,
            step: "done",
            installMessage: headline,
            error: errors.join("; "),
            installDetails: [...details, `Log: ${DEPS_LOG_PATH_HINT}`],
          });
          return;
        }

        set({
          installing: false,
          step: "done",
          installMessage: "All selected items installed successfully.",
          error: undefined,
          installDetails: [...details, `Log: ${DEPS_LOG_PATH_HINT}`],
        });
      },
      retryFailedDownloads: async () => {
        const failed = (
          Object.entries(get().actionStates) as Array<
            [InstallActionId, InstallActionState]
          >
        )
          .filter(([, s]) => s === "failed")
          .map(([id]) => id)
          .filter(
            (id) =>
              id === "preload_whisper" ||
              id === "install_vosk" ||
              id === "request_microphone",
          );
        if (failed.length === 0) return;
        const details: string[] = [];
        const pushDetails = (lines: string[]) => {
          details.push(...lines);
          set({ installDetails: [...details] });
        };
        set({
          installing: true,
          step: "progress",
          error: undefined,
          installDetails: [],
        });
        await depsAppendLog([`retry:start ids=${failed.join(",")}`]);
        const setAction = (id: InstallActionId, state: InstallActionState) => {
          set((s) => ({
            actionStates: { ...s.actionStates, [id]: state },
          }));
        };
        const { failed: stillFailed, errors } = await runNonPrivileged(
          failed,
          setAction,
          pushDetails,
        );
        await get().refresh();
        set({
          installing: false,
          step: "done",
          installMessage:
            stillFailed.length === 0
              ? "Retry completed."
              : `Still failing:\n${errors.join("\n")}`,
          error: stillFailed.length ? errors.join("; ") : undefined,
          installDetails: [...details, `Log: ${DEPS_LOG_PATH_HINT}`],
        });
      },
    }),
    {
      name: "dreamcatcher.deps",
      partialize: (s) => ({
        dismissed: s.dismissed,
        lastCheckedAt: s.lastCheckedAt,
        everChecked: s.everChecked,
      }),
    },
  ),
);

registerOverlayCloser("deps", () => useDepsStore.getState().setOpen(false));
