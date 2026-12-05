export type ImageSource =
  | "upload"
  | "visualize"
  | "portrait"
  | "location"
  | "refine";

export type ProjectImage = {
  id: string;
  projectId: string;
  title: string;
  source: ImageSource;
  createdAt: string;
  /** Last generation / refine prompt used to create this image. */
  prompt?: string;
  /** Previous image id when this is a refine. */
  parentId?: string;
  mime: string;
  /** Extension without dot, e.g. png */
  ext: string;
  /** Soft-deleted; restore from Recycling Bin until purged. */
  deletedAt?: string;
};

export function isActiveImage(img: ProjectImage): boolean {
  return !img.deletedAt;
}

export type ProjectImageIndex = {
  projectId: string;
  images: ProjectImage[];
};

export function emptyImageIndex(projectId: string): ProjectImageIndex {
  return { projectId, images: [] };
}

export function newImageId(): string {
  return `img-${crypto.randomUUID()}`;
}

export function extFromMime(mime: string): string {
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "png";
}

export function parseDataUrl(dataUrl: string): { mime: string; base64: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!m) return null;
  return { mime: m[1], base64: m[2] };
}

/**
 * Build a **visible** refine prompt from prior prompt + user feedback.
 * Does **not** append hidden portrait Constraints — callers that need species
 * guardrails should wrap with `buildPortraitApiPrompt` once at API call time.
 * Store this visible string on the image meta so re-refine does not stack
 * Constraints into "Previous prompt".
 *
 * `humanoidForm` / `appearance` on extras are reserved for API-time constraint
 * helpers; they are not injected into the visible refine text.
 */
export function buildRefineImagePrompt(
  previousPrompt: string,
  feedback: string,
  extras?: {
    species?: string;
    name?: string;
    /** Reserved — applied via buildPortraitApiPrompt, not here. */
    humanoidForm?: boolean;
    /** Reserved — applied via buildPortraitApiPrompt, not here. */
    appearance?: string;
  },
): string {
  const parts = [
    "Revise the previous image description. Keep what the user liked; change only what they request.",
  ];
  if (extras?.name?.trim()) parts.push(`Subject: ${extras.name.trim()}`);
  const species = extras?.species?.trim() ?? "";
  if (species) {
    parts.push(`Species: ${species}.`);
  }
  if (previousPrompt.trim()) {
    parts.push(`Previous prompt:\n${previousPrompt.trim()}`);
  }
  parts.push(`User feedback (keep / change):\n${feedback.trim()}`);
  return parts.join("\n\n").slice(0, 4000);
}
