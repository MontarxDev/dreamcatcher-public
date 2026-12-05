import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { Button } from "@/components/ui/button";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { X } from "lucide-react";

/** Modal to pick an image from the project repository. */
export function PickImageDialog({
  open,
  onClose,
  onPick,
  title = "Pick from Images",
}: {
  open: boolean;
  onClose: () => void;
  onPick: (imageId: string) => void;
  title?: string;
}) {
  const images = useImageRepoStore((s) => s.images);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[var(--dc-z-dropdown)] flex items-center justify-center bg-[var(--dc-scrim,rgb(0_0_0/0.68))] p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div data-dialog-header="" className="flex items-center justify-between border-b border-[var(--dc-border)] px-4 py-3">
          <h3 className="font-medium">{title}</h3>
          <button
            type="button"
            className="dc-icon-btn-sm hover:bg-[var(--dc-hover-fill)]"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4">
          {images.length === 0 ? (
            <p className="text-sm text-[var(--dc-ink-muted)]">
              No images in the repository yet. Upload or generate one first.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {images.map((img) => (
                <div
                  key={img.id}
                  className="overflow-hidden rounded-lg border border-[var(--dc-border)]"
                >
                  <RepoImageThumb
                    imageId={img.id}
                    alt={img.title}
                    className="w-full hover:ring-2 hover:ring-[var(--dc-accent)]"
                    imgClassName="h-24 w-full object-cover"
                    enableLightbox={false}
                    onClick={() => {
                      onPick(img.id);
                      onClose();
                    }}
                  />
                  <span className="block truncate px-1 py-0.5 text-xs">
                    {img.title}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div data-dialog-footer="" className="border-t border-[var(--dc-border)] px-4 py-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
