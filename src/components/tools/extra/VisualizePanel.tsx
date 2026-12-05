import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { hasSecretKey } from "@/ai/secrets";
import {
  DEFAULT_HYBRID_TOOL_SOURCE,
  VisualizeNeedsGrokError,
  type VisualizeKind,
} from "@/ai/types";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import { runVisualize } from "@/domain/tools/runVisualize";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSparkSettings } from "@/stores/sparkSettings";

export function VisualizePanel({ onDone }: { onDone?: () => void }) {
  const openTo = useSettingsStore((s) => s.openTo);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const hybridToolSource = useSettingsStore((s) => s.hybridToolSource);
  const pending = useSparkSettings((s) => s.pendingSource);
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [hasImageKey, setHasImageKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = resolveToolSource({ pending, allowCursorExpand: true });

  const visualizeSource =
    hybridToolSource.visualize ?? DEFAULT_HYBRID_TOOL_SOURCE.visualize ?? "cloud";

  const imageProvider =
    aiMode === "local"
      ? null
      : aiMode === "cloud"
        ? cloudProvider
        : visualizeSource === "cloud"
          ? cloudProvider
          : null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (imageProvider === "grok") {
        const ok = await hasSecretKey("grok");
        if (!cancelled) setHasImageKey(ok);
      } else if (imageProvider === "openai") {
        const ok = await hasSecretKey("openai");
        if (!cancelled) setHasImageKey(ok);
      } else {
        if (!cancelled) setHasImageKey(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageProvider]);

  const imagesAllowed =
    imageProvider === "grok" || imageProvider === "openai"
      ? hasImageKey
      : false;

  const run = (k: VisualizeKind) => {
    setError(null);
    void runVisualize(k)
      .then(() => onDone?.())
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Visualize failed");
        if (err instanceof VisualizeNeedsGrokError) {
          // keep CTA path available
        }
      });
  };

  if (aiMode === "local") {
    return (
      <div className="space-y-2 p-1">
        <p className="text-sm font-medium">Visualize</p>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Visualize needs Cloud or Hybrid with Visualize set to Cloud (Grok or
          OpenAI).
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => {
            openTo("ai");
            onDone?.();
          }}
        >
          Open AI & Models
        </Button>
      </div>
    );
  }

  if (aiMode === "hybrid" && visualizeSource === "local") {
    return (
      <div className="space-y-2 p-1">
        <p className="text-sm font-medium">Visualize</p>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Visualize is set to Local in Hybrid routing. Switch it to Cloud in
          Settings → AI.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => {
            openTo("ai");
            onDone?.();
          }}
        >
          Open AI & Models
        </Button>
      </div>
    );
  }

  if (imageProvider !== "grok" && imageProvider !== "openai") {
    return (
      <div className="space-y-2 p-1">
        <p className="text-sm font-medium">Visualize</p>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Pick Grok or OpenAI as the cloud provider for images.
        </p>
        <Button
          type="button"
          size="sm"
          className="w-full"
          onClick={() => {
            openTo("ai");
            onDone?.();
          }}
        >
          Open AI & Models
        </Button>
      </div>
    );
  }

  if (!imagesAllowed) {
    return (
      <div className="space-y-2 p-1">
        <p className="text-sm font-medium">Visualize</p>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Add a {imageProvider === "grok" ? "Grok" : "OpenAI"} API key for
          images. Keys stay in secure storage.
        </p>
        <Button
          type="button"
          size="sm"
          className="w-full"
          onClick={() => {
            openTo("ai");
            onDone?.();
          }}
        >
          Connect {imageProvider === "grok" ? "Grok" : "OpenAI"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-1">
      <p className="text-sm font-medium">Visualize</p>
      <p className="text-xs italic text-[var(--dc-ink-muted)] line-clamp-2">
        {source?.text || "Select text or use recent prose."}
      </p>
      <div className="flex flex-col gap-1">
        {(
          [
            ["scene", "Generate scene image"],
            ["portrait", "Character portrait"],
            ["cover", "Cover art"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            disabled={busy}
            onClick={() => run(id)}
            className={cn(
              "rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)] disabled:opacity-40",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}
