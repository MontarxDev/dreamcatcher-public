import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { SwapFade, useKeyedDirection } from "@/components/ui/SwapFade";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { AiSetupStep } from "./AiSetupStep";
import { TutorialIntro } from "./TutorialIntro";
import { TUTORIAL_SLIDES, type TutorialSlide } from "./tutorialSlides";
import "./tutorial.css";

/** Inert slides + the live AI setup step right after Welcome. */
export const FIRST_RUN_SLIDES: TutorialSlide[] = [
  TUTORIAL_SLIDES[0]!,
  {
    id: "ai-setup",
    kicker: "Your AI",
    title: "Set up AI",
    render: () => <AiSetupStep />,
  },
  ...TUTORIAL_SLIDES.slice(1),
];

const SLIDE_ORDER = FIRST_RUN_SLIDES.map((s) => s.id);
/** Longer than the 6px tab swap — the tutorial panel is wide enough to read the glide. */
const SLIDE_TRAVEL = 16;

export function FirstRunTutorialModal() {
  const open = useShellStore((s) => s.tutorialOpen);
  const setTutorialOpen = useShellStore((s) => s.setTutorialOpen);
  const completeTutorial = useSettingsStore((s) => s.completeTutorial);
  const [index, setIndex] = useState(0);
  const slides = FIRST_RUN_SLIDES;
  const introSeen = useSettingsStore((s) => s.tutorialIntroSeen);
  const tutorialCompleted = useSettingsStore((s) => s.tutorialCompleted);
  const markIntroSeen = useSettingsStore((s) => s.markTutorialIntroSeen);
  const startSlide = useShellStore((s) => s.tutorialStartSlide);
  const clearStartSlide = useShellStore((s) => s.clearTutorialStartSlide);
  // "Show me the rules" (and similar) open straight on a step, no intro.
  useEffect(() => {
    if (!open || !startSlide) return;
    const i = slides.findIndex((x) => x.id === startSlide);
    if (i >= 0) setIndex(i);
    clearStartSlide();
  }, [open, startSlide, slides, clearStartSlide]);
  const showIntro = open && !introSeen && !tutorialCompleted && !startSlide;
  const slide = slides[index] ?? slides[0];
  const direction = useKeyedDirection(slide.id, SLIDE_ORDER);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const wasLast = useRef(false);
  const pendingTabFocus = useRef<string | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;

  const finish = useCallback(() => {
    completeTutorial();
    setTutorialOpen(false);
    setIndex(0);
  }, [completeTutorial, setTutorialOpen]);

  const go = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(slides.length - 1, next)));
    },
    [slides.length],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") {
        return;
      }
      const panel = document.getElementById("dc-tutorial-title")?.closest("[role='dialog']");
      if (!panel) return;
      if (document.querySelector("[data-overlay-above]")) return;
      const active = document.activeElement;
      if (active instanceof Element && active !== document.body && !panel.contains(active)) return;
      const fromTab = active instanceof Element && active.getAttribute("role") === "tab";
      e.preventDefault();
      const i = indexRef.current;
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? slides.length - 1
            : e.key === "ArrowRight"
              ? Math.min(slides.length - 1, i + 1)
              : Math.max(0, i - 1);
      if (fromTab) pendingTabFocus.current = slides[next]?.id ?? null;
      setIndex(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, slides]);

  useEffect(() => {
    const id = pendingTabFocus.current;
    if (!id) return;
    pendingTabFocus.current = null;
    document.getElementById(`dc-tutorial-tab-${id}`)?.focus();
  }, [index]);

  const isLast = index >= slides.length - 1;

  useEffect(() => {
    if (!open) {
      wasLast.current = isLast;
      return;
    }
    if (wasLast.current === isLast) return;
    wasLast.current = isLast;
    const panel = document.getElementById("dc-tutorial-title")?.closest("[role='dialog']");
    const active = document.activeElement;
    if (!panel || active == null || active === document.body || !panel.contains(active)) {
      primaryRef.current?.focus();
    }
  }, [isLast, open]);

  if (!open) return null;
  if (showIntro) return <TutorialIntro onDone={markIntroSeen} />;

  const progress = `Slide ${index + 1} of ${slides.length}`;
  const progressDetail = `${progress}: ${slide.title}`;

  return (
    <OverlayDialog
      open={open}
      onClose={finish}
      titleId="dc-tutorial-title"
      describedBy="dc-tutorial-status"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="dc-tutorial-panel w-full max-w-3xl"
    >
      <header className="dc-tutorial-header">
        <div className="dc-tutorial-kicker-row">
          <p className="dc-tutorial-kicker">{slide.kicker}</p>
          <p className="dc-tutorial-count" aria-hidden="true">
            <strong>{index + 1}</strong>
            <span> of {slides.length}</span>
          </p>
        </div>
        <h2 id="dc-tutorial-title" className="dc-serif">
          {slide.title}
        </h2>
        <div
          className="dc-tutorial-meter"
          role="progressbar"
          aria-label="Tutorial progress"
          aria-valuemin={1}
          aria-valuemax={slides.length}
          aria-valuenow={index + 1}
          aria-valuetext={progressDetail}
        >
          <span style={{ transform: `scaleX(${(index + 1) / slides.length})` }} />
        </div>
      </header>
      <p id="dc-tutorial-status" className="dc-tutorial-sr" role="status" aria-label={progressDetail}>
        {progress}
      </p>
      <div
        className="dc-tutorial-stage"
        id="dc-tutorial-panel"
        role="tabpanel"
        aria-labelledby={`dc-tutorial-tab-${slide.id}`}
        data-slide={slide.id}
      >
        <SwapFade
          viewKey={slide.id}
          direction={direction}
          travel={SLIDE_TRAVEL}
          className="dc-tutorial-swap"
        >
          {slide.render()}
        </SwapFade>
      </div>
      <div className="dc-tutorial-footer">
        <Button type="button" variant="ghost" onClick={finish}>
          Skip
        </Button>
        <div className="dc-tutorial-dots" role="tablist" aria-label="Tutorial progress">
          {slides.map((s, i) => (
            <button
              key={s.id}
              id={`dc-tutorial-tab-${s.id}`}
              type="button"
              className="dc-tutorial-dot"
              role="tab"
              aria-label={`Slide ${i + 1} of ${slides.length}: ${s.title}`}
              aria-selected={i === index}
              aria-controls="dc-tutorial-panel"
              aria-current={i === index ? "true" : undefined}
              tabIndex={i === index ? 0 : -1}
              data-complete={i < index ? "true" : undefined}
              onClick={() => go(i)}
            />
          ))}
        </div>
        <div className="dc-tutorial-nav">
          <Button type="button" variant="outline" disabled={index === 0} onClick={() => go(index - 1)}>
            Back
          </Button>
          {isLast ? (
            <Button ref={primaryRef} type="button" onClick={finish}>
              Start writing
            </Button>
          ) : (
            <Button ref={primaryRef} type="button" onClick={() => go(index + 1)}>
              Next
            </Button>
          )}
        </div>
      </div>
    </OverlayDialog>
  );
}
