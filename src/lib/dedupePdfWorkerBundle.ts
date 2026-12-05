/**
 * Vite emits `import("pdfjs-dist/build/pdf.worker.min.mjs?url")` as two files:
 * a tiny JS facade (`export default` of `new URL("….mjs")`) and the worker
 * asset. Drop the facade and point importers at the .mjs.
 */

export type PdfWorkerBundleItem = {
  type: string;
  fileName: string;
  code?: string;
  dynamicImports?: string[];
};

const FACADE_FILE = /(?:^|\/)pdf\.worker\.min-[A-Za-z0-9_-]+\.js$/;
const WORKER_URL =
  /new\s+URL\(\s*(['"])([^'"]*?pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs)\1\s*,\s*import\.meta\.url\s*\)/;

function basename(file: string): string {
  const i = file.lastIndexOf("/");
  return i === -1 ? file : file.slice(i + 1);
}

function dirOf(file: string): string {
  const i = file.lastIndexOf("/");
  return i === -1 ? "" : file.slice(0, i);
}

/** Posix path from `fromFile`'s directory to `toFile`. */
function relativeAssetUrl(fromFile: string, toFile: string): string {
  const from = dirOf(fromFile).split("/").filter(Boolean);
  const to = toFile.split("/").filter(Boolean);
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  const parts = [...Array.from({ length: from.length - i }, () => ".."), ...to.slice(i)];
  const rel = parts.join("/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Mutates `bundle`. Returns true when a facade was removed.
 * A facade that is still named in some chunk (and was not an `import()`
 * literal we could rewrite) is left in place.
 */
export function dedupePdfWorkerBundle(
  bundle: Record<string, PdfWorkerBundleItem>,
): boolean {
  const facades = Object.entries(bundle).filter(([, item]) => {
    if (item.type !== "chunk" || !item.code) return false;
    if (!FACADE_FILE.test(item.fileName)) return false;
    if (item.code.length > 4096) return false;
    return WORKER_URL.test(item.code);
  });
  if (facades.length === 0) return false;

  let removed = false;
  for (const [key, facade] of facades) {
    const code = facade.code ?? "";
    const match = WORKER_URL.exec(code);
    if (!match) continue;
    const assetBase = basename(match[2]);
    const assets = Object.values(bundle).filter(
      (item) =>
        item.type === "asset" &&
        (item.fileName === assetBase || item.fileName.endsWith(`/${assetBase}`)),
    );
    if (assets.length !== 1) continue;

    const facadeBase = basename(facade.fileName);
    const importRe = new RegExp(
      `import\\(\\s*(['"])(?:\\.\\/)?${escapeRe(facadeBase)}\\1\\s*\\)`,
      "g",
    );
    const asset = assets[0];

    for (const item of Object.values(bundle)) {
      if (item.type !== "chunk" || item === facade || !item.code) continue;
      if (!item.code.includes(facadeBase)) continue;
      const rel = relativeAssetUrl(item.fileName, asset.fileName);
      const replacement = `Promise.resolve({default:""+new URL(${JSON.stringify(rel)},import.meta.url).href})`;
      const next = item.code.replace(importRe, replacement);
      if (next === item.code) continue;
      item.code = next;
      if (item.dynamicImports) {
        item.dynamicImports = item.dynamicImports.filter(
          (dep) => basename(dep) !== facadeBase,
        );
      }
    }

    const stillNamed = Object.values(bundle).some(
      (item) =>
        item.type === "chunk" &&
        item !== facade &&
        item.code?.includes(facadeBase),
    );
    if (stillNamed) continue;
    delete bundle[key];
    removed = true;
  }
  return removed;
}
