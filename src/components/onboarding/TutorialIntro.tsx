import { useEffect, useRef, useState } from "react";
import { DEDICATION_LINE_1, DEDICATION_LINE_2 } from "@/components/about/aboutCopy";

export const INTRO_LOGO_MS = 2800;
export const INTRO_DEDICATION_MS = 3200;
const FADE_MS = 450;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** The dreamcatcher builds itself: hoop draws, web weaves, beads and feathers drop. */
export function DreamcatcherBuild({ still = false }: { still?: boolean }) {
  const spokes = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { x: 100 + Math.cos(a) * 62, y: 92 + Math.sin(a) * 62, i };
  });
  return (
    <svg
      className={`dc-intro-build${still ? " is-still" : ""}`}
      viewBox="0 0 200 250"
      role="img"
      aria-label="A dreamcatcher being woven"
    >
      <circle className="dc-intro-hoop" cx="100" cy="92" r="64" pathLength={100} />
      {spokes.map((s) => (
        <line
          key={s.i}
          className="dc-intro-web"
          x1="100"
          y1="92"
          x2={s.x}
          y2={s.y}
          pathLength={100}
          style={{ animationDelay: `${700 + s.i * 70}ms` }}
        />
      ))}
      <circle className="dc-intro-web dc-intro-ring" cx="100" cy="92" r="40" pathLength={100} />
      <circle className="dc-intro-web dc-intro-ring" cx="100" cy="92" r="20" pathLength={100} style={{ animationDelay: "1500ms" }} />
      <circle className="dc-intro-bead" cx="100" cy="92" r="5" />
      {[64, 100, 136].map((x, i) => (
        <g key={x} className="dc-intro-drop" style={{ animationDelay: `${1700 + i * 160}ms` }}>
          <line className="dc-intro-string" x1={x} y1={x === 100 ? 156 : 146} x2={x} y2={x === 100 ? 200 : 186} />
          <circle className="dc-intro-bead" cx={x} cy={x === 100 ? 180 : 168} r="4" />
          <path className="dc-intro-feather" d={`M${x} ${x === 100 ? 198 : 184}c8 7 10 20 0 32-10-12-8-25 0-32Z`} />
        </g>
      ))}
    </svg>
  );
}

/**
 * First-run intro, shown once: the logo builds by itself, fades to the
 * dedication, then fades to the tutorial. Skip / any key / click advance.
 * Reduced motion: the finished logo, cross-fades only.
 */
export function TutorialIntro({ onDone }: { onDone: () => void }) {
  const reduced = prefersReducedMotion();
  const [phase, setPhase] = useState<"logo" | "dedication">("logo");
  const [fading, setFading] = useState(false);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  const advance = () => {
    if (phase === "logo") {
      setFading(true);
      window.setTimeout(() => {
        setPhase("dedication");
        setFading(false);
      }, reduced ? 0 : FADE_MS);
    } else {
      setFading(true);
      window.setTimeout(finish, reduced ? 0 : FADE_MS);
    }
  };
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  useEffect(() => {
    const t = window.setTimeout(
      () => advanceRef.current(),
      phase === "logo" ? INTRO_LOGO_MS : INTRO_DEDICATION_MS,
    );
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") finish();
      else advanceRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`dc-intro${fading ? " is-fading" : ""}${reduced ? " is-reduced" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="DreamCatcher intro"
      data-testid="tutorial-intro"
      data-phase={phase}
      onClick={() => advanceRef.current()}
    >
      {phase === "logo" ? (
        <div className="dc-intro-stage">
          <DreamcatcherBuild still={reduced} />
          <p className="dc-intro-wordmark dc-serif">DreamCatcher</p>
        </div>
      ) : (
        <div className="dc-intro-stage">
          <p className="dc-tutorial-dedication">
            {DEDICATION_LINE_1}
            <span className="dc-tutorial-dedication-rule" aria-hidden="true" />
            <span className="dc-tutorial-dedication-sub">{DEDICATION_LINE_2}</span>
          </p>
        </div>
      )}
      <button
        type="button"
        className="dc-intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        Skip intro
      </button>
    </div>
  );
}
