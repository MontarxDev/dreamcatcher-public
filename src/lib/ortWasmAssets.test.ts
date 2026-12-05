import { describe, expect, it } from "vitest";
import { ORT_WASM_FILES, ortWasmPath, ortWasmMiddleware } from "@/lib/ortWasmAssets";
import { existsSync } from "node:fs";

describe("ortWasmAssets", () => {
  it("ships both non-threaded ONNX runtime binaries from node_modules", () => {
    expect(ORT_WASM_FILES).toEqual(["ort-wasm-simd.wasm"]);
    for (const f of ORT_WASM_FILES) expect(existsSync(ortWasmPath(f))).toBe(true);
  });

  it("dev middleware serves /ort/<file> as application/wasm and ignores other paths", () => {
    const headers: Record<string, string> = {};
    let body: Buffer | null = null;
    const res = {
      setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = v),
      end: (b: Buffer) => (body = b),
      statusCode: 0,
    };
    let nexted = 0;
    ortWasmMiddleware({ url: "/ort/ort-wasm-simd.wasm?x=1" } as never, res as never, () => nexted++);
    expect(headers["content-type"]).toBe("application/wasm");
    expect(body!.length).toBeGreaterThan(1_000_000);
    expect(nexted).toBe(0);
    ortWasmMiddleware({ url: "/ort/../../etc/passwd" } as never, res as never, () => nexted++);
    ortWasmMiddleware({ url: "/other" } as never, res as never, () => nexted++);
    expect(nexted).toBe(2);
  });
});
