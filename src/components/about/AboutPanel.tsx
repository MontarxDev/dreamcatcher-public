import { Button } from "@/components/ui/button";
import { collectDiagnostics } from "@/domain/about/diagnostics";
import { APP_VERSION } from "@/lib/appVersion";
import { buildLine } from "@/lib/buildInfo";
import { useDepsStore } from "@/stores/depsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import { isTauri } from "@/ai/proxyClient";
import {
  ABOUT_CREDITS,
  ABOUT_LICENSE,
  ABOUT_TAGLINE,
  ABOUT_TITLE,
  DEDICATION_LINE_1,
  DEDICATION_LINE_2,
  HELP_TIP,
  THIRD_PARTY_LICENSES,
  aboutVersionLine,
} from "@/components/about/aboutCopy";

/**
 * Shared About + Help surface. Used by the command-palette About dialog and by
 * Settings > About. `titleId` lets a dialog wire its aria-labelledby; in
 * Settings the heading is just a heading. `onNavigate` runs after an action
 * that leaves the surface (the dialog closes itself there).
 */
export function AboutPanel({
  titleId,
  onNavigate,
}: {
  titleId?: string;
  onNavigate?: () => void;
}) {
  const leave = () => onNavigate?.();
  return (
    <div className="space-y-3 text-sm" data-testid="about-panel">
      <h2 id={titleId} className="dc-serif text-2xl">
        {ABOUT_TITLE}
      </h2>
      <p className="text-[var(--dc-ink-muted)]">{ABOUT_TAGLINE}</p>
      <p>{aboutVersionLine(APP_VERSION)}</p>
      <p
        className="text-center text-xs italic leading-relaxed text-[var(--dc-ink-muted)]"
        data-testid="about-dedication"
      >
        {DEDICATION_LINE_1}
        <br />
        {DEDICATION_LINE_2}
      </p>
      <p>{buildLine()}</p>
      <p>{ABOUT_LICENSE}</p>
      <p>{ABOUT_CREDITS}</p>
      <ul className="list-disc space-y-1 pl-5 text-[var(--dc-ink-muted)]">
        {THIRD_PARTY_LICENSES.map((item) => (
          <li key={item.name}>
            {item.name} — {item.license}
          </li>
        ))}
      </ul>
      <p className="text-[var(--dc-ink-muted)]">{HELP_TIP}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            useShellStore.getState().setWhatsNewOpen(true);
            leave();
          }}
        >
          What's new
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void (async () => {
              if (!isTauri()) {
                toast("Open the desktop app to see the data folder.", "info");
                return;
              }
              try {
                const dir = await invoke<string>("get_app_data_dir");
                await openPath(dir);
              } catch {
                toast("Couldn't open the data folder.", "error");
              }
            })();
          }}
        >
          Open data folder
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void (async () => {
              try {
                const text = await collectDiagnostics();
                await navigator.clipboard.writeText(text);
                toast("Copied diagnostics", "success");
              } catch {
                toast("Couldn't copy diagnostics.", "error");
              }
            })();
          }}
        >
          Copy diagnostics
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            // Opens the tutorial without touching tutorialCompleted.
            useShellStore.getState().setTutorialOpen(true);
            leave();
          }}
        >
          Replay tutorial
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            useSettingsStore.getState().openTo("shortcuts");
            leave();
          }}
        >
          Keyboard shortcuts
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            useSettingsStore.getState().setOpen(false);
            leave();
            void useDepsStore.getState().openAndRefresh();
          }}
        >
          Run system check
        </Button>
      </div>
    </div>
  );
}
