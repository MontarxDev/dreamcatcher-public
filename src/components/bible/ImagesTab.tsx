import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { assignPrimaryPortrait } from "@/domain/bible/portraitGallery";
import type { ProjectImage } from "@/domain/images/types";
import { useBibleStore } from "@/stores/bibleStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { toast } from "@/stores/toastStore";
import { ImagePlus, Trash2, Upload } from "lucide-react";

export function ImagesTab() {
  const data = useBibleStore((s) => s.data);
  const setData = useBibleStore((s) => s.setData);
  const images = useImageRepoStore((s) => s.images);
  const loading = useImageRepoStore((s) => s.loading);
  const addFromDataUrl = useImageRepoStore((s) => s.addFromDataUrl);
  const remove = useImageRepoStore((s) => s.remove);
  const resolveUrl = useImageRepoStore((s) => s.resolveUrl);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignId, setAssignId] = useState<string | null>(null);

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
      void addFromDataUrl({
        title: file.name.replace(/\.[^.]+$/, "") || "Upload",
        source: "upload",
        dataUrl: url,
      })
        .then(() => setError(null))
        .catch((err) =>
          setError(err instanceof Error ? err.message : "Upload failed"),
        )
        .finally(() => setBusy(false));
    };
    reader.readAsDataURL(file);
  };

  const assignToCharacter = (imageId: string, characterId: string) => {
    setData({
      ...data,
      characters: data.characters.map((c) =>
        c.id === characterId
          ? {
              ...c,
              ...assignPrimaryPortrait(c, imageId),
              portraitDataUrl: undefined,
            }
          : c,
      ),
    });
    setAssignId(null);
  };

  const assignToLocation = (imageId: string, locationId: string) => {
    setData({
      ...data,
      world: {
        ...data.world,
        locations: data.world.locations.map((l) =>
          l.id === locationId ? { ...l, referenceImageId: imageId } : l,
        ),
      },
    });
    setAssignId(null);
  };

  const onDownload = async (img: ProjectImage) => {
    const url = await resolveUrl(img.id);
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${img.title || img.id}.${img.ext || "png"}`;
    a.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
        <div>
          <h3 className="font-medium">Image Repository</h3>
          <p className="mt-0.5 text-sm text-[var(--dc-ink-muted)]">
            Project images for portraits, locations, and Visualize saves
          </p>
        </div>
        <div className="flex gap-2">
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
            size="sm"
            className="gap-1"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="size-3.5" />
            Upload
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-[var(--dc-danger-fg)]">{error}</p>}

      {loading && images.length === 0 ? (
        <p className="text-sm text-[var(--dc-ink-muted)]">Loading images…</p>
      ) : images.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-8 text-center">
          <ImagePlus className="mx-auto size-8 text-[var(--dc-ink-muted)]" />
          <p className="mt-3 text-sm font-medium">No images yet</p>
          <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">
            Upload here, generate a character portrait or location reference, or
            save from History → Visualize.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((img) => (
            <div
              key={img.id}
              className="overflow-hidden rounded-xl bg-[var(--dc-panel-solid,#fff)] shadow-sm"
            >
              <RepoImageThumb
                imageId={img.id}
                alt={img.title}
                className="w-full"
                imgClassName="h-36 w-full object-cover"
              />
              <div className="space-y-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{img.title}</p>
                  <p className="text-xs uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    {img.source}
                  </p>
                </div>
                {assignId === img.id ? (
                  <div className="space-y-2 rounded-lg border border-[var(--dc-border)] p-2">
                    <p className="text-xs font-medium">Assign to character</p>
                    <select
                      className="w-full rounded border border-[var(--dc-border)] px-2 py-1 text-xs"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value)
                          assignToCharacter(img.id, e.target.value);
                      }}
                    >
                      <option value="">Select…</option>
                      {data.characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || "Unnamed"}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs font-medium">Assign to location</p>
                    <select
                      className="w-full rounded border border-[var(--dc-border)] px-2 py-1 text-xs"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value)
                          assignToLocation(img.id, e.target.value);
                      }}
                    >
                      <option value="">Select…</option>
                      {data.world.locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name || "Unnamed"}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setAssignId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAssignId(img.id)}
                    >
                      Assign
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void onDownload(img)}
                    >
                      Download
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1 text-[var(--dc-danger-fg)]"
                      onClick={() => {
                        void (async () => {
                          const name = img.title.trim() || "Image";
                          const ok = await requestConfirm(softDeleteCopy(name));
                          if (!ok) return;
                          await remove(img.id);
                          toast(
                            `Moved “${name}” to Recycling Bin`,
                            "success",
                          );
                        })();
                      }}
                    >
                      <Trash2 className="size-3" />
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
