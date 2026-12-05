import type { CSSProperties, ReactNode } from "react";

/**
 * In-house illustrations for the first-run tutorial. Strokes and fills are
 * CSS classes so every theme token (light and dark) paints them. No external
 * artwork.
 */

function ArtWell({
  id,
  plain = false,
  children,
}: {
  id: string;
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <figure
      className={plain ? "dc-tutorial-art dc-tutorial-art-plain" : "dc-tutorial-art"}
      data-art={id}
      aria-hidden="true"
    >
      {children}
    </figure>
  );
}

function Star({ x, y, delay }: { x: number; y: number; delay: string }) {
  const style = { animationDelay: delay } as CSSProperties;
  return (
    <path
      className="dc-fill-accent dc-tutorial-star dc-tutorial-anim"
      style={style}
      transform={`translate(${x} ${y})`}
      d="M0-6.5 1.5-1.5 6.5 0 1.5 1.5 0 6.5-1.5 1.5-6.5 0-1.5-1.5Z"
    />
  );
}

export function DedicationArt() {
  return (
    <ArtWell id="dedication" plain>
      <svg className="dc-tutorial-svg" viewBox="0 0 320 196">
        <Star x={46} y={34} delay="0ms" />
        <Star x={78} y={18} delay="280ms" />
        <Star x={268} y={46} delay="140ms" />
        <Star x={292} y={24} delay="420ms" />
        <path
          className="dc-fill-accent"
          d="M232 22a22 22 0 1 0 2 44 16 16 0 1 1-2-44Z"
          opacity="0.85"
        />
        <circle
          className="dc-stroke dc-tutorial-draw dc-tutorial-anim"
          cx="160"
          cy="86"
          r="54"
          pathLength={100}
        />
        <circle className="dc-stroke-soft" cx="160" cy="86" r="30" />
        <path
          className="dc-stroke-soft"
          d="M160 32v108M106 86h108M122 48l76 76M198 48l-76 76M138 40c14 16 30 16 44 0M138 132c14-16 30-16 44 0"
        />
        <circle className="dc-fill-accent" cx="160" cy="86" r="5" />
        <path className="dc-stroke" d="M124 136c-2 16-8 22-14 36" />
        <path className="dc-stroke" d="M160 140v38" />
        <path className="dc-stroke" d="M196 136c2 16 8 22 14 36" />
        <g className="dc-tutorial-feather dc-tutorial-anim">
          <path className="dc-fill-soft dc-stroke" d="M110 172c8 6 10 18 0 28-10-10-8-22 0-28Z" />
        </g>
        <g className="dc-tutorial-feather dc-tutorial-anim" style={{ animationDelay: "180ms" }}>
          <path className="dc-fill-accent dc-stroke" d="M160 178c9 7 11 20 0 32-11-12-9-25 0-32Z" opacity="0.9" />
        </g>
        <g className="dc-tutorial-feather dc-tutorial-anim" style={{ animationDelay: "320ms" }}>
          <path className="dc-fill-soft dc-stroke" d="M210 172c8 6 10 18 0 28-10-10-8-22 0-28Z" />
        </g>
      </svg>
    </ArtWell>
  );
}

export function WelcomeArt() {
  return (
    <ArtWell id="welcome">
      <svg className="dc-tutorial-svg" viewBox="0 0 240 210">
        <rect className="dc-fill-paper dc-stroke" x="36" y="14" width="168" height="112" rx="16" />
        <rect className="dc-fill-soft" x="48" y="26" width="144" height="88" rx="10" />
        <circle className="dc-fill-paper dc-stroke-accent" cx="156" cy="62" r="14" />
        <path className="dc-fill-bar" d="M48 92c22-20 40-8 62-12 24-4 34-22 82 8v26H48Z" />
        <path className="dc-stroke-soft" d="M120 26v88M48 70h144" />
        <rect className="dc-fill-paper dc-stroke" x="24" y="120" width="192" height="12" rx="4" />
        <path className="dc-fill-paper dc-stroke" d="M62 146h48c2 0 4 2 4 4v42H58v-42c0-2 2-4 4-4Z" />
        <path className="dc-fill-paper dc-stroke" d="M118 146h48c2 0 4 2 4 4v42h-56v-42c0-2 2-4 4-4Z" />
        <path className="dc-stroke-soft" d="M72 160h30M72 170h24M130 160h30M130 170h22" />
        <path
          className="dc-stroke-accent dc-tutorial-draw dc-tutorial-anim"
          pathLength={100}
          d="M176 196c18-22 28-40 16-58"
        />
        <path className="dc-fill-accent" d="M188 132c8 2 12 10 6 16-8-2-12-8-6-16Z" />
      </svg>
    </ArtWell>
  );
}

export function LibraryArt() {
  return (
    <ArtWell id="library">
      <svg className="dc-tutorial-svg" viewBox="0 0 220 180">
        <rect className="dc-fill-bar" x="18" y="132" width="184" height="10" rx="3" />
        <rect className="dc-fill-soft" x="18" y="142" width="184" height="6" rx="2" />
        <rect className="dc-fill-accent" x="36" y="64" width="22" height="68" rx="3" />
        <rect className="dc-fill-paper dc-stroke" x="64" y="46" width="26" height="86" rx="3" />
        <path className="dc-stroke-soft" d="M70 58h14M70 68h10" />
        <rect className="dc-fill-soft dc-stroke" x="96" y="72" width="20" height="60" rx="3" />
        <rect className="dc-fill-accent" x="122" y="54" width="24" height="78" rx="3" opacity="0.78" />
        <g transform="rotate(-9 176 96)">
          <rect className="dc-fill-paper dc-stroke-accent" x="158" y="52" width="22" height="78" rx="3" />
        </g>
        <circle className="dc-fill-accent" cx="176" cy="36" r="10" />
        <path className="dc-stroke" d="M176 31v10M171 36h10" />
      </svg>
    </ArtWell>
  );
}

export function DeskArt() {
  return (
    <ArtWell id="desk">
      <svg className="dc-tutorial-svg" viewBox="0 0 220 180">
        <rect className="dc-fill-paper dc-stroke" x="28" y="28" width="118" height="128" rx="8" />
        <path className="dc-fill-accent" d="M28 28h118v8H28Z" opacity="0.85" />
        <path className="dc-stroke-soft" d="M42 56h88M42 70h76M42 84h82M42 98h64" />
        <rect className="dc-fill-soft" x="42" y="112" width="72" height="8" rx="2" />
        <rect className="dc-fill-bar dc-stroke" x="158" y="28" width="36" height="128" rx="8" />
        <rect className="dc-fill-accent" x="166" y="42" width="20" height="8" rx="2" />
        <path className="dc-stroke-soft" d="M166 64h20M166 78h16M166 92h20M166 106h12" />
        <path
          className="dc-stroke-accent dc-tutorial-draw dc-tutorial-anim"
          pathLength={100}
          d="M154 150c10-16 8-28-2-36"
        />
      </svg>
    </ArtWell>
  );
}

export function SelectionArt() {
  return (
    <ArtWell id="selection-hero">
      <svg className="dc-tutorial-svg" viewBox="0 0 220 180">
        <rect className="dc-fill-paper dc-stroke" x="24" y="22" width="172" height="96" rx="10" />
        <path className="dc-stroke-soft" d="M40 46h132M40 62h120M40 78h96" />
        <rect className="dc-fill-accent dc-tutorial-swipe dc-tutorial-anim" x="40" y="70" width="78" height="14" rx="3" />
        <rect className="dc-fill-paper dc-stroke" x="36" y="128" width="148" height="28" rx="14" />
        <circle className="dc-fill-accent" cx="54" cy="142" r="5" />
        <path className="dc-stroke-soft" d="M68 142h28M104 142h22M134 142h28" />
      </svg>
    </ArtWell>
  );
}

export function BibleArt() {
  return (
    <ArtWell id="bible-continuity">
      <svg className="dc-tutorial-svg" viewBox="0 0 220 180">
        <path
          className="dc-stroke-accent dc-tutorial-draw dc-tutorial-anim"
          pathLength={100}
          d="M78 88c24 28 40 28 64 0"
        />
        <rect className="dc-fill-paper dc-stroke" x="22" y="36" width="78" height="92" rx="12" />
        <circle className="dc-fill-soft dc-stroke" cx="61" cy="68" r="14" />
        <path className="dc-stroke" d="M61 60v6M61 82c-10 8-16 14-16 22h32c0-8-6-14-16-22Z" />
        <path className="dc-stroke-soft" d="M36 112h50" />
        <rect className="dc-fill-paper dc-stroke" x="120" y="36" width="78" height="92" rx="12" />
        <path className="dc-fill-accent" d="M159 58c8 10 8 18 0 28-8-10-8-18 0-28Z" />
        <circle className="dc-fill-accent" cx="159" cy="54" r="4" />
        <path className="dc-stroke-soft" d="M136 112h48M136 100h36" />
      </svg>
    </ArtWell>
  );
}

export function ReadyArt() {
  return (
    <ArtWell id="ready" plain>
      <svg className="dc-tutorial-svg dc-tutorial-seal dc-tutorial-anim" viewBox="0 0 180 150">
        <Star x={24} y={28} delay="0ms" />
        <Star x={156} y={24} delay="200ms" />
        <Star x={148} y={118} delay="360ms" />
        <Star x={30} y={112} delay="120ms" />
        <circle className="dc-fill-soft dc-stroke-accent" cx="90" cy="74" r="40" />
        <circle className="dc-stroke" cx="90" cy="74" r="30" />
        <path
          className="dc-stroke-accent dc-tutorial-draw dc-tutorial-anim"
          pathLength={100}
          d="M74 76l10 10 22-24"
        />
      </svg>
    </ArtWell>
  );
}
