import { BRAINSTORM_HELP } from "@/content/helpText";
import { useRef, useState, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { FloatingLayer, pointAnchor } from "@/components/ui/FloatingLayer";
import { focusManuscript } from "@/components/ui/focusManuscript";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import type { FloatRect } from "@/lib/floatingPosition";
import {
  Brain,
  Building2,
  ChevronDown,
  Dices,
  MapPin,
  MessageCircle,
  Mountain,
  Package,
  Sparkles,
  Tags,
  Users,
  Wand2,
} from "lucide-react";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useSettingsStore } from "@/stores/settingsStore";
import { CardCountSelect } from "@/components/tools/shared/CardCountSelect";
import { StyleToolToggle } from "@/components/tools/shared/StyleToolToggle";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import { runBrainstorm } from "@/domain/tools/runSpark";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { useShellStore } from "@/stores/shellStore";
import {
  BRAINSTORM_CATEGORIES,
  useSparkSettings,
  type BrainstormCategoryId,
} from "@/stores/sparkSettings";

const CATEGORY_ICONS: Record<BrainstormCategoryId, ReactNode> = {
  dialogue: <MessageCircle className="size-8 text-teal-500" />,
  characters: <Users className="size-8 text-fuchsia-500" />,
  "world-building": <Building2 className="size-8 text-amber-500" />,
  "plot-points": <Sparkles className="size-8 text-yellow-500" />,
  names: <Tags className="size-8 text-violet-500" />,
  places: <Mountain className="size-8 text-sky-500" />,
  objects: <Package className="size-8 text-rose-400" />,
  descriptions: <MapPin className="size-8 text-cyan-500" />,
  "something-else": <Wand2 className="size-8 text-pink-500" />,
};

export function BrainstormPanel({
  onClose,
  className,
}: {
  onClose?: () => void;
  className?: string;
}) {
  const lastCategory = useSparkSettings((s) => s.brainstormCategory);
  const cardCount = useSparkSettings((s) => s.brainstormCardCount);
  const setCardCount = useSparkSettings((s) => s.setBrainstormCardCount);
  const setPendingSource = useSparkSettings((s) => s.setPendingSource);
  const canGenerate = useCanUseAi();
  const aiMode = useSettingsStore((s) => s.aiMode);
  const offlineHint = aiOfflineHint(aiMode);
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);

  const fire = async (
    categoryId: BrainstormCategoryId,
    surprise = false,
  ) => {
    setError(null);
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (source) setPendingSource(source);
    if (!canGenerate) {
      setError(offlineHint);
      return;
    }
    onClose?.();
    try {
      await runBrainstorm({
        categoryId,
        sourceText: source?.text,
        surprise,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Brainstorm failed");
    }
  };

  const surprise = () => {
    const pick =
      BRAINSTORM_CATEGORIES[
        Math.floor(Math.random() * BRAINSTORM_CATEGORIES.length)
      ];
    void fire(pick.id, true);
  };

  const openKeepers = () => {
    onClose?.();
    useShellStore.getState().setRightSidebarTab("history");
    useShellStore.getState().setRightSidebarCollapsed(false);
  };

  return (
    <div
      className={cn(
        // Fill parent .dc-anchored-menu / .dc-float-menu (26rem). A fixed 28rem
        // width here overflowed the shell and clipped the right edge ("Surprise m").
        "dc-menu w-full max-w-full box-border p-4",
        className,
      )}
    >
      {!canGenerate && (
        <p className="dc-banner-warn mb-3 rounded-lg px-2.5 py-1.5 text-xs leading-snug">
          {offlineHint}
        </p>
      )}
      <div className="mb-3">
        <StyleToolToggle tool="brainstorm" />
      </div>
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="dc-serif min-w-0 flex-1 text-lg leading-snug">
          What do you want to brainstorm?
        </h2>
        <button
          type="button"
          disabled={busy || !canGenerate}
          onClick={surprise}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--dc-surface)] px-2.5 py-1 text-xs font-medium ring-1 ring-[var(--dc-border)] hover:ring-[var(--dc-accent)] disabled:opacity-40"
        >
          <Dices className="size-3.5" />
          Surprise me
        </button>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dc-ink-muted)]">
        Ideas land in History.{" "}
        <span className="font-medium text-[var(--dc-ink)]">Keep</span> favorites,
        then add them to the Bible or a scene. The manuscript stays untouched.{" "}
        <button
          type="button"
          onClick={openKeepers}
          className="font-medium text-[var(--dc-accent-text)] underline-offset-2 hover:underline"
        >
          Open History
        </button>
      </p>

      <div className="mb-3 space-y-1.5 border-b border-[var(--dc-border)] pb-3">
        <CardCountSelect
          value={cardCount}
          onChange={setCardCount}
          min={1}
          max={6}
          disabled={busy}
          variant="segmented"
        />
        <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
          Set cards, then click a category to run.
        </p>
      </div>

      <div className="grid grid-cols-4 overflow-hidden rounded-xl border border-[var(--dc-border)]">
        {BRAINSTORM_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            disabled={busy || !canGenerate}
            data-tooltip={BRAINSTORM_HELP[cat.id]}
            onClick={() => void fire(cat.id)}
            className={cn(
              "flex flex-col items-center justify-center gap-2 border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2 py-4 text-center hover:bg-[var(--dc-hover-fill)] disabled:opacity-40",
              cat.wide && "col-span-2",
              lastCategory === cat.id &&
                "bg-[var(--dc-surface)] ring-1 ring-inset ring-[var(--dc-accent)]",
            )}
          >
            {CATEGORY_ICONS[cat.id]}
            <span className="text-xs font-medium leading-snug">
              {cat.label}
            </span>
          </button>
        ))}
      </div>

      {error && <p className="mt-2 text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}

export function BrainstormButton() {
  const openTool = useShellStore((s) => s.openTool);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setPendingSource = useSparkSettings((s) => s.setPendingSource);
  const canGenerate = useCanUseAi();
  const aiMode = useSettingsStore((s) => s.aiMode);
  const offlineHint = aiOfflineHint(aiMode);
  const open = openTool === "brainstorm";
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpenTool(null));

  const openPanel = () => {
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (source) setPendingSource(source);
    setOpenTool(open ? null : "brainstorm");
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={openPanel}
        className="dc-pill"
        aria-expanded={open}
        title={canGenerate ? "Brainstorm" : offlineHint}
      >
        <Brain className="size-3.5 opacity-70" />
        Brainstorm
        <ChevronDown className="size-3.5 opacity-60" />
      </button>
      {open && (
        <AnchoredMenu
          ref={menuRef}
          anchorRef={rootRef}
          // Width/overflow live on .dc-anchored-menu; panel owns .dc-menu chrome
          // (same pattern as UnpinnedToolHost brainstormPanel).
          className="dc-anchored-menu"
          onEscape={() => {
            setOpenTool(null);
            focusManuscript();
          }}
        >
          <BrainstormPanel onClose={() => setOpenTool(null)} />
        </AnchoredMenu>
      )}
    </div>
  );
}

export function FloatingBrainstormPanel({
  top,
  left,
  anchor,
  onClose,
}: {
  top: number;
  left: number;
  /** Live selection rect; the panel flips/shifts to stay fully on screen. */
  anchor?: () => FloatRect | null;
  onClose: () => void;
}) {
  return (
    <FloatingLayer
      className="dc-float-menu"
      data-spark-panel
      onMouseDown={(e) => e.preventDefault()}
      anchor={anchor ?? pointAnchor(top, left)}
      align={anchor ? "center" : "start"}
      gap={anchor ? 8 : 0}
    >
      <BrainstormPanel onClose={onClose} />
    </FloatingLayer>
  );
}
