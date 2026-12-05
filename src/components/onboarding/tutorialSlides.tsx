import type { CSSProperties, ReactNode } from "react";
import { SELECTION_RULES_TEXT } from "@/content/selectionRules";
import { DEDICATION_LINE_1, DEDICATION_LINE_2 } from "@/components/about/aboutCopy";
import {
  BibleArt,
  DedicationArt,
  DeskArt,
  LibraryArt,
  ReadyArt,
  SelectionArt,
  WelcomeArt,
} from "./tutorialArt";

export type TutorialSlideId =
  | "dedication"
  | "welcome"
  | "ai-setup"
  | "library"
  | "desk"
  | "selection-hero"
  | "bible-continuity"
  | "ready";

export type TutorialSlide = {
  id: TutorialSlideId;
  kicker: string;
  title: string;
  render: () => ReactNode;
};

const HERO_TOOL_LABELS = [
  "Comment",
  "Rewrite",
  "Expand",
  "Describe",
  "Quick Edit",
  "Brainstorm",
  "More",
] as const;

const READY_ITEMS = [
  "Library for projects",
  "Desk with pinned tools",
  "Highlight text for Rewrite and more",
  "Story Bible & Continuity when you need them",
] as const;

const CONFETTI: { x: string; delay: string; tone: "accent" | "ink" | "paper"; rot: number; shape: "bar" | "round" }[] = [
  { x: "8%", delay: "0ms", tone: "accent", rot: -24, shape: "bar" },
  { x: "18%", delay: "80ms", tone: "ink", rot: 18, shape: "round" },
  { x: "28%", delay: "40ms", tone: "paper", rot: -12, shape: "bar" },
  { x: "40%", delay: "160ms", tone: "accent", rot: 32, shape: "round" },
  { x: "52%", delay: "20ms", tone: "ink", rot: -28, shape: "bar" },
  { x: "63%", delay: "120ms", tone: "accent", rot: 14, shape: "bar" },
  { x: "74%", delay: "60ms", tone: "paper", rot: -18, shape: "round" },
  { x: "84%", delay: "180ms", tone: "ink", rot: 26, shape: "bar" },
  { x: "92%", delay: "100ms", tone: "accent", rot: -8, shape: "round" },
  { x: "34%", delay: "200ms", tone: "paper", rot: 22, shape: "bar" },
  { x: "58%", delay: "140ms", tone: "accent", rot: -16, shape: "round" },
  { x: "14%", delay: "220ms", tone: "ink", rot: 10, shape: "bar" },
];

function delayStyle(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}

/** Kept for the About panel / replays; the first-run intro shows the dedication now. */
export function DedicationScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-dedication-scene">
      <DedicationArt />
      <p className="dc-tutorial-dedication">
        {DEDICATION_LINE_1}
        <span className="dc-tutorial-dedication-rule" aria-hidden="true" />
        <span className="dc-tutorial-dedication-sub">{DEDICATION_LINE_2}</span>
      </p>
    </div>
  );
}

function WelcomeScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-split">
      <WelcomeArt />
      <div className="dc-tutorial-copy">
        <p className="dc-tutorial-body">
          Your personal writing studio — offline-first, calm, and ready when you
          are.
        </p>
        <div className="dc-tutorial-mock dc-tutorial-shelf" aria-hidden="true">
          <div className="dc-tutorial-shelf-chrome">
            <span className="dc-tutorial-brand-mark">DreamCatcher</span>
            <span className="dc-tutorial-shelf-label">Studio</span>
          </div>
          <div className="dc-tutorial-shelf-board">
            <div className="dc-tutorial-shelf-rail" />
            <div className="dc-tutorial-shelf-ghosts">
              <span className="dc-tutorial-spine dc-tutorial-anim" style={delayStyle(0)} />
              <span className="dc-tutorial-spine dc-tutorial-spine-tall dc-tutorial-anim" style={delayStyle(1)} />
              <span className="dc-tutorial-spine dc-tutorial-anim" style={delayStyle(2)} />
            </div>
            <p className="dc-tutorial-shelf-empty">Empty studio — waiting for your first draft</p>
          </div>
          <div className="dc-tutorial-cue">New project</div>
        </div>
      </div>
    </div>
  );
}

function LibraryScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-split">
      <LibraryArt />
      <div className="dc-tutorial-copy">
        <p className="dc-tutorial-body">
          Home holds your projects. Start fresh or import a manuscript.
        </p>
        <div className="dc-tutorial-mock dc-tutorial-home" aria-hidden="true">
          <div className="dc-tutorial-home-bar">
            <span className="dc-tutorial-brand-mark">DreamCatcher</span>
            <span className="dc-tutorial-home-chip">Library</span>
          </div>
          <div className="dc-tutorial-home-grid">
            <div className="dc-tutorial-home-card dc-tutorial-home-card-ghost dc-tutorial-anim" style={delayStyle(0)}>
              <span className="dc-tutorial-card-stripe" />
              <span className="dc-tutorial-card-title">Harbor Lights</span>
              <span className="dc-tutorial-card-meta">12,480 words</span>
            </div>
            <div className="dc-tutorial-home-card dc-tutorial-home-card-ghost dc-tutorial-anim" style={delayStyle(1)}>
              <span className="dc-tutorial-card-stripe dc-tutorial-card-stripe-alt" />
              <span className="dc-tutorial-card-title">Untitled</span>
              <span className="dc-tutorial-card-meta">No text yet</span>
            </div>
            <div className="dc-tutorial-home-card dc-tutorial-home-card-cta">
              <button
                type="button"
                className="dc-tutorial-pulse dc-tutorial-anim"
                tabIndex={-1}
                onClick={(e) => {
                  e.preventDefault();
                }}
              >
                New project
              </button>
              <span className="dc-tutorial-hint">or Import</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DeskScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-split">
      <DeskArt />
      <div className="dc-tutorial-copy">
        <p className="dc-tutorial-body">
          The writing desk keeps pins, History, and your draft in one calm place.
        </p>
        <div className="dc-tutorial-mock dc-tutorial-desk" aria-hidden="true">
          <div className="dc-tutorial-chapters">
            <span className="dc-tutorial-chapter dc-tutorial-chapter-active">Chapter 1</span>
            <span className="dc-tutorial-chapter">Chapter 2</span>
          </div>
          <div className="dc-tutorial-pins">
            <span className="dc-tutorial-pin dc-tutorial-pin-active">Write</span>
            <span className="dc-tutorial-pin">Rewrite</span>
          </div>
          <div className="dc-tutorial-editor-pane">
            <div className="dc-tutorial-editor-rule" />
            <p className="dc-tutorial-editor-line">
              Once upon a quiet morning
              <span className="dc-tutorial-caret dc-tutorial-anim" />
            </p>
            <p className="dc-tutorial-editor-line dc-tutorial-editor-line-muted">
              the ink dried slowly on the page.
            </p>
          </div>
          <aside className="dc-tutorial-history">
            <strong>History</strong>
            <span className="dc-tutorial-history-item dc-tutorial-anim" style={delayStyle(0)}>
              Draft saved
            </span>
            <span className="dc-tutorial-history-item dc-tutorial-anim" style={delayStyle(1)}>
              Rewrite · 2m
            </span>
          </aside>
        </div>
      </div>
    </div>
  );
}

function SelectionHeroScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-split">
      <SelectionArt />
      <div className="dc-tutorial-copy">
        <p className="dc-tutorial-body">
          Highlight text in the editor to open selection tools — Rewrite, Expand,
          and more.
        </p>
        <p className="dc-tutorial-body dc-tutorial-limits" data-testid="tutorial-selection-rules">
          {SELECTION_RULES_TEXT}
        </p>
        <div className="dc-tutorial-mock dc-tutorial-hero" aria-hidden="true">
          <p className="dc-tutorial-manuscript">
            The door{" "}
            <mark className="dc-tutorial-highlight dc-tutorial-anim">
              creaked open
            </mark>{" "}
            into the dark hall.
          </p>
          <div
            className="dc-tutorial-selection-pill dc-tutorial-anim"
            role="presentation"
          >
            {HERO_TOOL_LABELS.map((label, i) => (
              <span
                key={label}
                className={
                  label === "Rewrite"
                    ? "dc-tutorial-tool dc-tutorial-tool-active dc-tutorial-anim"
                    : "dc-tutorial-tool dc-tutorial-anim"
                }
                style={delayStyle(i)}
              >
                {label}
              </span>
            ))}
          </div>
          <div className="dc-tutorial-rewrite-block">
            <span className="dc-tutorial-rewrite-label">Example rewrite</span>
            <p className="dc-tutorial-rewrite-line dc-tutorial-anim">
              The door groaned open into the shadowed hall.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function BibleContinuityScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-split">
      <BibleArt />
      <div className="dc-tutorial-copy">
        <p className="dc-tutorial-body">
          Story Bible remembers people and places. Continuity Coach flags soft
          spots gently.
        </p>
        <div className="dc-tutorial-bible-row" aria-hidden="true">
          <div className="dc-tutorial-bible-card dc-tutorial-anim" style={delayStyle(0)}>
            <strong>Story Bible</strong>
            <span className="dc-tutorial-card-kicker">Characters · Places · Lore</span>
            <ul className="dc-tutorial-bible-list">
              <li>Mira Vale — protagonist</li>
              <li>Ash Harbor — coastal town</li>
            </ul>
          </div>
          <div className="dc-tutorial-coach-card dc-tutorial-anim" style={delayStyle(1)}>
            <strong>Continuity Coach</strong>
            <span className="dc-tutorial-card-kicker">Advisory peek — no red pen</span>
            <p className="dc-tutorial-coach-note">
              Soft tip: Mira&apos;s coat was navy earlier — keep it consistent?
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReadyScene() {
  return (
    <div className="dc-tutorial-scene dc-tutorial-ready">
      <div className="dc-tutorial-celebrate" data-celebrate="ready" aria-hidden="true">
        {CONFETTI.map((piece) => (
          <span
            key={`${piece.x}-${piece.delay}`}
            className="dc-tutorial-confetti dc-tutorial-anim"
            data-tone={piece.tone}
            data-shape={piece.shape}
            style={
              {
                left: piece.x,
                animationDelay: piece.delay,
                "--rot": `${piece.rot}deg`,
              } as CSSProperties
            }
          />
        ))}
        <ReadyArt />
      </div>
      <p className="dc-tutorial-body">You are ready to write.</p>
      <ul className="dc-tutorial-checklist">
        {READY_ITEMS.map((item, i) => (
          <li key={item} className="dc-tutorial-anim" style={delayStyle(i)}>
            <svg className="dc-tutorial-check" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.25" />
              <path d="M4.6 8.2 7 10.4 11.4 5.6" pathLength={100} />
            </svg>
            {item}
          </li>
        ))}
      </ul>
      <p className="dc-tutorial-replay-tip">
        Replay anytime from Help → Replay tutorial
      </p>
    </div>
  );
}

export const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    id: "welcome",
    kicker: "First run",
    title: "Welcome to DreamCatcher",
    render: () => <WelcomeScene />,
  },
  {
    id: "library",
    kicker: "Home",
    title: "Your library",
    render: () => <LibraryScene />,
  },
  {
    id: "desk",
    kicker: "One calm place",
    title: "The writing desk",
    render: () => <DeskScene />,
  },
  {
    id: "selection-hero",
    kicker: "The one move",
    title: "Highlight → tools",
    render: () => <SelectionHeroScene />,
  },
  {
    id: "bible-continuity",
    kicker: "Keep the story true",
    title: "Story Bible & Continuity",
    render: () => <BibleContinuityScene />,
  },
  {
    id: "ready",
    kicker: "Begin",
    title: "You're ready",
    render: () => <ReadyScene />,
  },
];
