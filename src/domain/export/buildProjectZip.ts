import type { ProjectImage, ProjectImageIndex } from "@/domain/images/types";
import {
  PROJECT_ZIP_FORMAT,
  PROJECT_ZIP_VERSION,
  type ProjectZipBuildInput,
  type ProjectZipPayload,
} from "@/domain/export/types";
import { unzipStore, zipStore, type ZipEntry, base64ToBytes, bytesToBase64 } from "@/domain/export/zip";
import { filterKnownStoryToolIds } from "@/domain/storyTools/builtin";

/**
 * Hard-block: real secret shapes / secret-like JSON fields.
 * Fiction may still mention "api key" or "Authorization" — those are soft-only.
 */
const HARD_SECRET_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /secrets\.json/i, label: "secrets.json" },
  // Explicit key maps / secret-shaped JSON fields with non-trivial values
  {
    re: /"(?:api[_-]?key|apiKey|secretKey|accessToken|authToken)"\s*:\s*"[^"]{8,}"/i,
    label: "secret-like JSON field",
  },
  // Provider id → key maps (secrets.json / accidental dumps)
  {
    re: /"(?:grok|openai|anthropic|gemini|custom)"\s*:\s*"[^"]{8,}"/i,
    label: "provider key field",
  },
  // High-entropy provider tokens
  { re: /\bxai-[a-zA-Z0-9_-]{12,}\b/, label: "xai- key" },
  { re: /\bsk-live-[a-zA-Z0-9_-]{16,}\b/, label: "sk-live key" },
  { re: /\bsk-ant-[a-zA-Z0-9_-]{16,}\b/, label: "anthropic sk-ant key" },
  { re: /\bsk-proj-[a-zA-Z0-9_-]{16,}\b/, label: "openai sk-proj key" },
  { re: /\bAIza[0-9A-Za-z_-]{20,}\b/, label: "google/gemini AIza key" },
  // Legacy OpenAI-style (no hyphens after sk-)
  { re: /\bsk-[a-zA-Z0-9]{24,}\b/, label: "long sk- key" },
];

/**
 * Prose-like false positives — soft-warn only; do not block fiction export.
 * (Dialogue: "Authorization denied", "where's the api key", short sk- placeholders.)
 */
const SOFT_SECRET_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\bAuthorization\b/i, label: "Authorization" },
  { re: /\bapi[_ -]?key\b/i, label: "api key (prose)" },
  { re: /\bsk-[a-zA-Z0-9]{2,23}\b/, label: "short sk- token" },
];

export type SecretScanResult = {
  hardMatches: string[];
  softMatches: string[];
};

/** Scan serialized export for secret-like content (hard vs soft). */
export function scanSecrets(serialized: string): SecretScanResult {
  const hardMatches: string[] = [];
  const softMatches: string[] = [];
  for (const { re, label } of HARD_SECRET_PATTERNS) {
    if (re.test(serialized)) hardMatches.push(label);
  }
  for (const { re, label } of SOFT_SECRET_PATTERNS) {
    if (re.test(serialized)) softMatches.push(label);
  }
  return { hardMatches, softMatches };
}

export type ProjectZipImageFile = {
  id: string;
  ext: string;
  /** Raw image bytes as base64 (not a data URL). */
  base64: string;
};

export type ProjectZipImageBundle = {
  index: ProjectImageIndex;
  files: ProjectZipImageFile[];
};

export type DecodedProjectZip = {
  payload: ProjectZipPayload;
  images?: ProjectZipImageBundle;
};

/**
 * Strip all history image URLs from archives:
 * - data: omitted for size (regenerate via Visualize)
 * - http(s)/file/javascript never re-exported (import safety)
 */
function sanitizeHistory(
  cards: ProjectZipBuildInput["history"],
): ProjectZipPayload["history"] {
  return cards.map((c) => {
    const { imageUrl, ...rest } = c;
    if (!imageUrl) return c;
    return {
      ...rest,
      imageUrl: undefined,
      content:
        rest.content ||
        "[Image omitted from export — regenerate via Visualize]",
    };
  });
}

export function buildProjectZipPayload(input: ProjectZipBuildInput): ProjectZipPayload {
  const payload: ProjectZipPayload = {
    format: PROJECT_ZIP_FORMAT,
    version: PROJECT_ZIP_VERSION,
    exportedAt: new Date().toISOString(),
    project: {
      id: input.project.id,
      name: input.project.name,
      createdAt: input.project.createdAt,
      updatedAt: input.project.updatedAt,
    },
    documents: input.documents.map((d) => ({
      id: d.id,
      projectId: d.projectId,
      parentId: d.parentId,
      title: d.title,
      kind: d.kind,
      body: d.body,
      sortOrder: d.sortOrder,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      excludeFromAi: Boolean(d.excludeFromAi),
    })),
    storyBible: {
      enabled: input.storyBible.enabled,
      data: input.storyBible.data,
    },
    history: sanitizeHistory(input.history),
    canvas: input.canvas,
    // Code-only catalog: never export prompt templates, only which known
    // builtin ids the user favorited/pinned.
    storyTools: {
      favorites: filterKnownStoryToolIds(input.storyTools.favorites),
      pinnedIds: filterKnownStoryToolIds(input.storyTools.pinnedIds),
    },
  };

  // Optional phased fields — omit when empty so older readers stay happy.
  if (input.draft && (input.draft.scenes?.length || input.draft.extraInstructions)) {
    payload.draft = {
      scenes: input.draft.scenes ?? [],
      extraInstructions: input.draft.extraInstructions,
      proseMode: input.draft.proseMode,
    };
  }
  if (input.worldMap) {
    payload.worldMap = input.worldMap;
  }
  if (input.seriesMembership?.seriesName) {
    payload.seriesMembership = input.seriesMembership;
  }

  return payload;
}

/**
 * Assert serialized payload does not contain real secrets.
 * Soft (prose-like) matches are returned for optional warn UI; they do not throw.
 */
export function assertNoSecrets(serialized: string): string[] {
  const { hardMatches, softMatches } = scanSecrets(serialized);
  if (hardMatches.length > 0) {
    throw new Error(
      `Export blocked: payload matched forbidden secret pattern (${hardMatches[0]}). API keys must never be exported.`,
    );
  }
  return softMatches;
}

export function encodeProjectZip(
  payload: ProjectZipPayload,
  images?: ProjectZipImageBundle,
): Uint8Array {
  const json = JSON.stringify(payload, null, 2);
  assertNoSecrets(json);
  const entries: ZipEntry[] = [
    {
      name: "manifest.json",
      data: new TextEncoder().encode(
        JSON.stringify(
          {
            format: payload.format,
            version: payload.version,
            exportedAt: payload.exportedAt,
          },
          null,
          2,
        ),
      ),
    },
    { name: "project.json", data: new TextEncoder().encode(json) },
  ];

  // Soft-deleted images must not travel in portable archives.
  const activeImages = (images?.index.images ?? []).filter((img) => !img.deletedAt);
  const activeIds = new Set(activeImages.map((img) => img.id));
  const activeFiles = (images?.files ?? []).filter((f) => activeIds.has(f.id));

  if (activeFiles.length > 0) {
    const indexForExport: ProjectImageIndex = {
      projectId: images!.index.projectId,
      images: activeImages.map((img) => ({ ...img })),
    };
    entries.push({
      name: "images/index.json",
      data: new TextEncoder().encode(JSON.stringify(indexForExport, null, 2)),
    });
    for (const file of activeFiles) {
      entries.push({
        name: `images/${file.id}.${file.ext || "png"}`,
        data: base64ToBytes(file.base64),
      });
    }
  }

  return zipStore(entries);
}

export function decodeProjectZip(bytes: Uint8Array): DecodedProjectZip {
  // Prefer ZIP; also accept raw JSON for resilience
  const asText = (() => {
    try {
      return new TextDecoder().decode(bytes);
    } catch {
      return "";
    }
  })();

  if (asText.trimStart().startsWith("{")) {
    const parsed = JSON.parse(asText) as ProjectZipPayload;
    return { payload: validatePayload(parsed) };
  }

  const entries = unzipStore(bytes);
  const projectEntry =
    entries.find((e) => e.name === "project.json") ??
    entries.find((e) => e.name.endsWith("project.json"));
  if (!projectEntry) {
    const backupEntry = entries.find(
      (e) => e.name === "backup.json" || e.name.endsWith("/backup.json"),
    );
    if (backupEntry) {
      throw new Error(
        "That file is a DreamCatcher backup. Restore it from Settings → Backups → Import backup file.",
      );
    }
    throw new Error("Invalid project archive: missing project.json");
  }
  const parsed = JSON.parse(
    new TextDecoder().decode(projectEntry.data),
  ) as ProjectZipPayload;
  const payload = validatePayload(parsed);

  const indexEntry = entries.find(
    (e) => e.name === "images/index.json" || e.name.endsWith("images/index.json"),
  );
  if (!indexEntry) {
    return { payload };
  }

  const index = JSON.parse(
    new TextDecoder().decode(indexEntry.data),
  ) as ProjectImageIndex;
  const files: ProjectZipImageFile[] = [];
  for (const img of index.images) {
    const name = `images/${img.id}.${img.ext || "png"}`;
    const entry =
      entries.find((e) => e.name === name) ??
      entries.find((e) => e.name.endsWith(`/${img.id}.${img.ext || "png"}`));
    if (entry) {
      files.push({
        id: img.id,
        ext: img.ext || "png",
        base64: bytesToBase64(entry.data),
      });
    }
  }

  return {
    payload,
    images: { index, files },
  };
}

function validatePayload(parsed: ProjectZipPayload): ProjectZipPayload {
  if (parsed.format !== PROJECT_ZIP_FORMAT) {
    throw new Error(`Unsupported archive format: ${String(parsed.format)}`);
  }
  if (!parsed.project?.name || !Array.isArray(parsed.documents)) {
    throw new Error("Invalid project archive: missing project or documents");
  }
  assertNoSecrets(JSON.stringify(parsed));
  return parsed;
}

export function suggestedExportFilename(projectName: string): string {
  const safe =
    projectName
      .trim()
      .replace(/[^\w\-]+/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 48) || "project";
  return `${safe}.zip`;
}

/** Remap image ids' projectId for import into a new project. */
export function remapImageIndex(
  index: ProjectImageIndex,
  newProjectId: string,
): ProjectImage[] {
  return index.images.map((img) => ({
    ...img,
    projectId: newProjectId,
  }));
}
