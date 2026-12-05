import { describe, expect, it } from "vitest";
import { base64ToFloat32, f32ToBase64 } from "@/domain/stt/capture";

describe("base64ToFloat32", () => {
  it("round-trips Float32Array from Rust-style base64", () => {
    const original = new Float32Array([0, 0.5, -0.25, 1]);
    const b64 = f32ToBase64(original);
    const decoded = base64ToFloat32(b64);
    expect(decoded).toBeInstanceOf(Float32Array);
    expect(decoded.constructor.name).toBe("Float32Array");
    expect(decoded.length).toBe(4);
    expect(decoded[0]).toBeCloseTo(0);
    expect(decoded[1]).toBeCloseTo(0.5);
    expect(decoded[2]).toBeCloseTo(-0.25);
    expect(decoded[3]).toBeCloseTo(1);
  });

  it("rejects non-aligned payloads", () => {
    expect(() => base64ToFloat32(btoa("abc"))).toThrow(/Invalid float32/);
  });
});
