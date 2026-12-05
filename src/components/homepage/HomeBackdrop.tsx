import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/motion";

const SPEED = 0.16;
const DPR_CAP = 1.5;

function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
}

/** Read a theme token and hand the shader a 0–1 RGBA tuple. */
function tokenColor(
  cs: CSSStyleDeclaration,
  name: string,
): [number, number, number, number] {
  const raw = cs.getPropertyValue(name).trim() || "#a78bfa";
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return [0.65, 0.55, 0.98, 1];
  probe.fillStyle = "#000000";
  probe.fillStyle = raw;
  const hex = probe.fillStyle;
  const n = hex.startsWith("#") ? hex.slice(1) : "a78bfa";
  const full = n.length === 3 ? n.split("").map((c) => c + c).join("") : n.padEnd(6, "0").slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
    1,
  ];
}

/**
 * Slow mesh gradient behind the project picker. Loaded only when the
 * Settings toggle is on. Pauses while the window is hidden or unfocused,
 * stays a static theme gradient under reduced motion or without WebGL2.
 */
export function HomeBackdrop() {
  const host = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(
    () => prefersReducedMotion() || !supportsWebGL2(),
  );

  useEffect(() => {
    if (fallback) return;
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let mount: { dispose: () => void; setSpeed: (n?: number) => void } | null = null;
    const reduce = () => {
      const hidden = document.hidden || !document.hasFocus();
      mount?.setSpeed(hidden ? 0 : SPEED);
    };

    void import("@paper-design/shaders")
      .then((mod) => {
        if (disposed || !host.current) return;
        const cs = getComputedStyle(document.documentElement);
        const colors = [
          "--dc-accent",
          "--dc-accent-text",
          "--dc-tool-bar",
          "--dc-chat-user",
        ].map((name) => tokenColor(cs, name));
        const area = Math.max(
          1,
          (el.clientWidth || window.innerWidth) * (el.clientHeight || window.innerHeight),
        );
        const sizing = mod.defaultObjectSizing;
        mount = new mod.ShaderMount(
          el,
          mod.meshGradientFragmentShader,
          {
            u_colors: colors,
            u_colorsCount: colors.length,
            u_distortion: 0.45,
            u_swirl: 0.12,
            u_grainMixer: 0.04,
            u_grainOverlay: 0.03,
            u_fit: mod.ShaderFitOptions.cover,
            u_scale: sizing.scale,
            u_rotation: sizing.rotation,
            u_originX: sizing.originX,
            u_originY: sizing.originY,
            u_offsetX: sizing.offsetX,
            u_offsetY: sizing.offsetY,
            u_worldWidth: sizing.worldWidth,
            u_worldHeight: sizing.worldHeight,
          },
          { alpha: true, premultipliedAlpha: false },
          SPEED,
          0,
          1,
          Math.floor(area * DPR_CAP * DPR_CAP),
        );
        reduce();
      })
      .catch(() => {
        if (!disposed) setFallback(true);
      });

    document.addEventListener("visibilitychange", reduce);
    window.addEventListener("blur", reduce);
    window.addEventListener("focus", reduce);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", reduce);
      window.removeEventListener("blur", reduce);
      window.removeEventListener("focus", reduce);
      mount?.dispose();
    };
  }, [fallback]);

  if (fallback) {
    return <div className="dc-home-fallback" data-testid="home-backdrop" aria-hidden />;
  }
  return (
    <div
      ref={host}
      className="pointer-events-none absolute inset-0"
      data-testid="home-backdrop"
      aria-hidden
    />
  );
}
