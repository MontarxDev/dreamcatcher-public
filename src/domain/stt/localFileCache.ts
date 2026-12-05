import type { LocalFileCache } from "@/domain/stt/whisperEnv";

/**
 * `{repo, file}` from the URL forms Transformers.js asks for:
 *  - https://huggingface.co/<owner>/<name>/resolve/main/<file>
 *  - /models/<owner>/<name>/<file>   (local-model-path form)
 */
export function parseModelUrl(url: string): { repo: string; file: string } | null {
  const hf = /huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\/(.+?)(?:[?#].*)?$/.exec(url);
  if (hf) return { repo: hf[1]!, file: hf[2]! };
  const local = /(?:^|\/)models\/([^/]+\/[^/]+)\/(.+?)(?:[?#].*)?$/.exec(url);
  if (local) return { repo: local[1]!, file: local[2]! };
  return null;
}

/** A Web-Cache-like object that serves the loaded files from memory. */
export function makeLocalFileCache(
  files: Record<string, ArrayBuffer>,
): LocalFileCache {
  return {
    async match(url: string) {
      const p = parseModelUrl(url);
      if (!p) return undefined;
      const buf = files[`${p.repo}/${p.file}`];
      if (!buf) return undefined;
      return new Response(buf.slice(0), {
        status: 200,
        headers: {
          "content-length": String(buf.byteLength),
          "content-type": p.file.endsWith(".json")
            ? "application/json"
            : "application/octet-stream",
        },
      });
    },
    async put() {
      /* never persist anything from the loader */
    },
  };
}
