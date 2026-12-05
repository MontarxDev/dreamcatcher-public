import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { dedupePdfWorkerBundle } from "./src/lib/dedupePdfWorkerBundle";
import { ortWasmAssets } from "./src/lib/ortWasmAssets";

function gitShortCommit(): string {
  try {
    return execSync("git rev-parse --short=12 HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

/**
 * Tauri release loads dist/ via a custom protocol. Absolute `/assets/…` paths and
 * Vite’s `crossorigin` attribute often make WebKitGTK drop JS/CSS → white screen.
 */
export default defineConfig(async () => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "tauri-strip-crossorigin",
      transformIndexHtml(html: string) {
        return html
          .replace(/\s+crossorigin(="[^"]*")?/gi, "")
          .replace(/\s+crossorigin(='[^']*')?/gi, "");
      },
    },
    ortWasmAssets(),
    {
      name: "dedupe-pdfjs-worker",
      generateBundle(_options, bundle) {
        dedupePdfWorkerBundle(bundle);
      },
    },
  ],
  define: {
    "import.meta.env.VITE_DC_COMMIT": JSON.stringify(gitShortCommit()),
    "import.meta.env.VITE_DC_DATE": JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // Relative asset URLs for packaged Tauri webviews
  base: "./",
  clearScreen: false,
  optimizeDeps: {
    exclude: ["@xenova/transformers"],
  },
  worker: {
    format: "es",
  },
  build: {
    // Vite 7 defaults are too new for many Mint WebKitGTK builds
    // @ts-expect-error process is a nodejs global
    target:
      process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    // @ts-expect-error process is a nodejs global
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    // @ts-expect-error process is a nodejs global
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    modulePreload: { polyfill: false },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
