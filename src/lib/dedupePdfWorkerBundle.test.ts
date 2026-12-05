import { describe, expect, it } from "vitest";
import { dedupePdfWorkerBundle } from "@/lib/dedupePdfWorkerBundle";

/**
 * Vite's dynamic `pdf.worker.min.mjs?url` import emits a tiny JS facade
 * plus the worker asset. The build should ship the asset only.
 */
describe("dedupePdfWorkerBundle", () => {
  it("inlines the url facade so only the .mjs worker remains", () => {
    const bundle: Record<string, {
      type: string;
      fileName: string;
      code?: string;
      source?: string;
      dynamicImports?: string[];
    }> = {
      "assets/pdf.worker.min-AAAA.js": {
        type: "chunk",
        fileName: "assets/pdf.worker.min-AAAA.js",
        code: 'const e=""+new URL("pdf.worker.min-BBBB.mjs",import.meta.url).href;export{e as default};',
        dynamicImports: [],
      },
      "assets/pdf.worker.min-BBBB.mjs": {
        type: "asset",
        fileName: "assets/pdf.worker.min-BBBB.mjs",
        source: "worker",
      },
      "assets/index-CCCC.js": {
        type: "chunk",
        fileName: "assets/index-CCCC.js",
        code: 'const n=await __vitePreload(()=>import("./pdf.worker.min-AAAA.js"),[],import.meta.url);pdf.GlobalWorkerOptions.workerSrc=n.default;',
        dynamicImports: ["assets/pdf.worker.min-AAAA.js"],
      },
      "assets/proseModeModels-DDDD.js": {
        type: "chunk",
        fileName: "assets/proseModeModels-DDDD.js",
        code: "export const x=1",
      },
    };

    expect(dedupePdfWorkerBundle(bundle)).toBe(true);
    expect(bundle["assets/pdf.worker.min-AAAA.js"]).toBeUndefined();
    expect(bundle["assets/pdf.worker.min-BBBB.mjs"]).toBeDefined();
    const index = bundle["assets/index-CCCC.js"].code ?? "";
    expect(index).not.toContain("pdf.worker.min-AAAA.js");
    expect(index).toContain('new URL("./pdf.worker.min-BBBB.mjs",import.meta.url)');
    expect(index).toContain("workerSrc=n.default");
    expect(bundle["assets/index-CCCC.js"].dynamicImports).toEqual([]);
    expect(bundle["assets/proseModeModels-DDDD.js"].code).toBe("export const x=1");
  });

  it("keeps a spaced new-URL facade from being emitted", () => {
    const bundle = {
      "assets/pdf.worker.min-AAAA.js": {
        type: "chunk",
        fileName: "assets/pdf.worker.min-AAAA.js",
        code: 'const e = "" + new URL("pdf.worker.min-BBBB.mjs", import.meta.url).href;\nexport { e as default };\n',
      },
      "assets/pdf.worker.min-BBBB.mjs": {
        type: "asset",
        fileName: "assets/pdf.worker.min-BBBB.mjs",
      },
      "assets/index-CCCC.js": {
        type: "chunk",
        fileName: "assets/index-CCCC.js",
        code: `const workerMod = await import('./pdf.worker.min-AAAA.js');\nworkerSrc = workerMod.default;\n`,
      },
    };
    dedupePdfWorkerBundle(bundle);
    expect(Object.keys(bundle).some((k) => k.endsWith(".js") && k.includes("pdf.worker"))).toBe(false);
    expect(bundle["assets/index-CCCC.js"].code).toContain("pdf.worker.min-BBBB.mjs");
  });

  it("does not drop a facade it could not rewrite", () => {
    const bundle = {
      "assets/pdf.worker.min-AAAA.js": {
        type: "chunk",
        fileName: "assets/pdf.worker.min-AAAA.js",
        code: 'const e=""+new URL("pdf.worker.min-BBBB.mjs",import.meta.url).href;export{e as default};',
      },
      "assets/pdf.worker.min-BBBB.mjs": {
        type: "asset",
        fileName: "assets/pdf.worker.min-BBBB.mjs",
      },
      "assets/index-CCCC.js": {
        type: "chunk",
        fileName: "assets/index-CCCC.js",
        code: "const n=await import(workerMap['pdf.worker.min-AAAA.js']);",
      },
    };
    expect(dedupePdfWorkerBundle(bundle)).toBe(false);
    expect(bundle["assets/pdf.worker.min-AAAA.js"]).toBeDefined();
  });

  it("is a no-op when the worker .js facade is already gone", () => {
    const bundle = {
      "assets/pdf.worker.min-BBBB.mjs": {
        type: "asset",
        fileName: "assets/pdf.worker.min-BBBB.mjs",
      },
    };
    expect(dedupePdfWorkerBundle(bundle)).toBe(false);
    expect(bundle["assets/pdf.worker.min-BBBB.mjs"]).toBeDefined();
  });
});
