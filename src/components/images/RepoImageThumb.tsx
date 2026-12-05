import { useEffect, useState } from "react";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import {
  useLightboxStore,
  type LightboxActions,
} from "@/stores/lightboxStore";
import { cn } from "@/lib/utils";

/** Resolves a repository image id to a URL and renders a clickable thumb. */
export function RepoImageThumb({
  imageId,
  alt,
  className,
  imgClassName,
  enableLightbox = true,
  onClick,
  lightboxActions,
}: {
  imageId?: string;
  alt?: string;
  className?: string;
  imgClassName?: string;
  enableLightbox?: boolean;
  onClick?: (url: string) => void;
  /** When set, opens lightbox with these portrait actions. */
  lightboxActions?: LightboxActions | (() => LightboxActions | undefined);
}) {
  const resolveUrl = useImageRepoStore((s) => s.resolveUrl);
  const getCachedUrl = useImageRepoStore((s) => s.getCachedUrl);
  const show = useLightboxStore((s) => s.show);
  const [url, setUrl] = useState<string | undefined>(() =>
    getCachedUrl(imageId),
  );

  useEffect(() => {
    if (!imageId) {
      setUrl(undefined);
      return;
    }
    const cached = getCachedUrl(imageId);
    if (cached) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    void resolveUrl(imageId).then((u) => {
      if (!cancelled) setUrl(u ?? undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [imageId, resolveUrl, getCachedUrl]);

  if (!imageId || !url) return null;

  return (
    <button
      type="button"
      className={cn("block overflow-hidden rounded", className)}
      onClick={() => {
        if (onClick) {
          onClick(url);
          return;
        }
        if (!enableLightbox) return;
        const actions =
          typeof lightboxActions === "function"
            ? lightboxActions()
            : lightboxActions;
        show(url, alt, actions);
      }}
      title={enableLightbox || onClick ? "Click to enlarge" : undefined}
    >
      <img
        src={url}
        alt={alt || ""}
        className={cn("object-cover", imgClassName)}
      />
    </button>
  );
}
