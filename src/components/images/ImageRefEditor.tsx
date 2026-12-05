import { useRef, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { generateCharacterPortrait } from "@/domain/bible/generateCharacterPortrait";
import { buildRefineImagePrompt } from "@/domain/images/types";
import { hasSecretKey } from "@/ai/secrets";
import {
  DEFAULT_HYBRID_TOOL_SOURCE,
  VisualizeNeedsGrokError,
} from "@/ai/types";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { LightboxActions } from "@/stores/lightboxStore";
import { ImagePlus, LoaderCircle, Trash2, Upload } from "lucide-react";

type ImageRefEditorProps = {
  imageId?: string;
  title: string;
  source: "portrait" | "location";
  defaultPrompt: string;
  /** Wrap visible prompt before calling the image API (hidden constraints). */
  toApiPrompt?: (visiblePrompt: string) => string;
  refineExtras?: {
    species?: string;
    name?: string;
    humanoidForm?: boolean;
    appearance?: string;
  };
  onAssign: (imageId: string | undefined) => void;
  /** Optional: open picker (parent shows repo assign UI). */
  onPickFromRepo?: () => void;
  /** Optional lightbox actions when clicking the featured thumb. */
  getLightboxActions?: (imageId: string) => LightboxActions | undefined;
};

export function ImageRefEditor({
  imageId,
  title,
  source,
  defaultPrompt,
  toApiPrompt,
  refineExtras,
  onAssign,
  onPickFromRepo,
  getLightboxActions,
}: ImageRefEditorProps) {
  const addFromDataUrl = useImageRepoStore((s) => s.addFromDataUrl);
  const openTo = useSettingsStore((s) => s.openTo);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const hybridToolSource = useSettingsStore((s) => s.hybridToolSource);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasImageKey, setHasImageKey] = useState(false);
  const [genPrompt, setGenPrompt] = useState(defaultPrompt);
  const [promptDirty, setPromptDirty] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [showRefine, setShowRefine] = useState(false);
  const [lastPrompt, setLastPrompt] = useState(defaultPrompt);

  useEffect(() => {
    if (!promptDirty) setGenPrompt(defaultPrompt);
  }, [defaultPrompt, promptDirty]);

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
      if (imageProvider === "grok" || imageProvider === "openai") {
        const ok = await hasSecretKey(imageProvider);
        if (!cancelled) setHasImageKey(ok);
      } else if (!cancelled) setHasImageKey(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [imageProvider]);

  const imagesAllowed =
    imageProvider === "grok" || imageProvider === "openai" ? hasImageKey : false;

  const resolveApiPrompt = (visible: string) =>
    toApiPrompt ? toApiPrompt(visible) : visible;

  const onUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : "";
      if (!url.startsWith("data:image/")) {
        setError("Could not read that image file");
        return;
      }
      setBusy(true);
      void addFromDataUrl({ title, source: "upload", dataUrl: url })
        .then((meta) => {
          onAssign(meta.id);
          setError(null);
        })
        .catch((err) =>
          setError(err instanceof Error ? err.message : "Upload failed"),
        )
        .finally(() => setBusy(false));
    };
    reader.readAsDataURL(file);
  };

  /**
   * Generate from a **visible** prompt. Always store the visible prompt on
   * the image meta (not the API prompt with hidden Constraints) so refine
   * does not stack suffixes. Constraints are applied once via toApiPrompt.
   */
  const runGenerate = async (visiblePrompt: string, parentId?: string) => {
    setError(null);
    setBusy(true);
    try {
      const apiPrompt = resolveApiPrompt(visiblePrompt);
      const url = await generateCharacterPortrait(apiPrompt);
      const meta = await addFromDataUrl({
        title,
        source: parentId ? "refine" : source,
        dataUrl: url,
        // Store visible prompt only — re-apply constraints at next API call.
        prompt: visiblePrompt,
        parentId,
      });
      onAssign(meta.id);
      setLastPrompt(visiblePrompt);
      setShowRefine(false);
      setFeedback("");
    } catch (err) {
      setError(
        err instanceof VisualizeNeedsGrokError || err instanceof Error
          ? err.message
          : "Generation failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const onRefine = async () => {
    if (!feedback.trim()) return;
    let prev = lastPrompt;
    if (imageId) {
      const images = useImageRepoStore.getState().images;
      const meta = images.find((i) => i.id === imageId);
      if (meta?.prompt) prev = meta.prompt;
    }
    // Visible refine body only; runGenerate wraps with toApiPrompt once.
    const visibleRefine = buildRefineImagePrompt(
      prev || genPrompt,
      feedback,
      refineExtras,
    );
    await runGenerate(visibleRefine, imageId);
  };

  return (
    <div className="space-y-3">
      {imageId && (
        <RepoImageThumb
          imageId={imageId}
          alt={title}
          imgClassName="max-h-48 w-auto rounded-lg border border-[var(--dc-border)] object-contain"
          lightboxActions={
            getLightboxActions
              ? () => getLightboxActions(imageId)
              : undefined
          }
        />
      )}

      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-[var(--dc-ink-muted)]">
          Generation prompt
        </span>
        <VoiceTextarea
          aria-label="Generation prompt"
          fieldId="image-ref-gen-prompt"
          className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-3 py-2 text-sm"
          value={genPrompt}
          onValueChange={(v) => {
            setPromptDirty(true);
            setGenPrompt(v);
          }}
        />
        <button
          type="button"
          className="mt-1 text-xs text-[var(--dc-ink-muted)] underline"
          onClick={() => {
            setPromptDirty(false);
            setGenPrompt(defaultPrompt);
          }}
        >
          Reset default prompt
        </button>
      </label>

      <div className="flex flex-wrap gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            onUpload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="size-3.5" />
          Upload
        </Button>
        <Button
          type="button"
          size="sm"
          className="gap-1"
          disabled={busy || !imagesAllowed || !genPrompt.trim()}
          onClick={() => void runGenerate(genPrompt)}
        >
          {busy ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <ImagePlus className="size-3.5" />
          )}
          Generate
        </Button>
        {onPickFromRepo && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPickFromRepo}
          >
            Pick from Images
          </Button>
        )}
        {imageId && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRefine((v) => !v)}
            >
              Update / Refine
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1 text-[var(--dc-danger-fg)]"
              onClick={() => {
                void (async () => {
                  const { requestConfirm } = await import(
                    "@/stores/confirmStore"
                  );
                  const ok = await requestConfirm({
                    title: "Unlink this image?",
                    description:
                      "Removes the reference only. The image stays in the Image Repository.",
                    confirmLabel: "Unlink",
                    mode: "generic",
                  });
                  if (ok) onAssign(undefined);
                })();
              }}
            >
              <Trash2 className="size-3.5" />
              Remove image
            </Button>
          </>
        )}
      </div>

      {showRefine && imageId && (
        <div className="space-y-2 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-2">
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Describe what to keep or change (does not replace Species /
            Appearance fields).
          </p>
          <VoiceTextarea
            aria-label="What to keep or change"
            fieldId="image-ref-feedback"
            className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
            placeholder="e.g. Keep the face, make the eyes greener, less fur…"
            value={feedback}
            onValueChange={(v) => setFeedback(v)}
          />
          <Button
            type="button"
            size="sm"
            disabled={busy || !feedback.trim() || !imagesAllowed}
            onClick={() => void onRefine()}
          >
            Apply refine
          </Button>
        </div>
      )}

      {!imagesAllowed && (
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Image generation needs Cloud or Hybrid with Visualize → Cloud.{" "}
          <button type="button" className="underline" onClick={() => openTo("ai")}>
            Open AI settings
          </button>
        </p>
      )}
      {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}
