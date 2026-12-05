import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useLightboxStore } from "@/stores/lightboxStore";
import {
  baseImageSizeFromRendered,
  clampPan,
  formatZoomPercent,
  resetZoom,
  zoomAtPointer,
  zoomIn,
  zoomOut,
  ZOOM_MAX,
  ZOOM_MIN,
  type Point,
} from "@/domain/images/lightboxZoom";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import {
  LoaderCircle,
  Minus,
  PencilLine,
  Plus,
  Star,
  Trash2,
  Unlink,
  X,
} from "lucide-react";

export function ImageLightbox() {
  const open = useLightboxStore((s) => s.open);
  const src = useLightboxStore((s) => s.src);
  const title = useLightboxStore((s) => s.title);
  const actions = useLightboxStore((s) => s.actions);
  const hide = useLightboxStore((s) => s.hide);

  const [showRefine, setShowRefine] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [scale, setScale] = useState(ZOOM_MIN);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragOrigin = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const sizeRef = useRef({
    viewport: { width: 0, height: 0 },
    image: { width: 0, height: 0 },
  });

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const img = imgRef.current;
    if (!vp || !img) return;
    const vr = vp.getBoundingClientRect();
    if (vr.width <= 0 || vr.height <= 0) return;

    // Prefer layout box (unscaled). Fall back to dividing out CSS scale from
    // the transformed bounding rect when offset size is unavailable.
    let baseW = img.offsetWidth;
    let baseH = img.offsetHeight;
    if (baseW <= 0 || baseH <= 0) {
      const ir = img.getBoundingClientRect();
      const base = baseImageSizeFromRendered(
        { width: ir.width, height: ir.height },
        scale,
      );
      baseW = base.width;
      baseH = base.height;
    }
    if (baseW <= 0 || baseH <= 0) return;

    sizeRef.current = {
      viewport: { width: vr.width, height: vr.height },
      image: { width: baseW, height: baseH },
    };
  }, [scale]);

  const reclampPan = useCallback(
    (nextScale: number, nextPan: Point) => {
      measure();
      return clampPan(
        nextPan,
        nextScale,
        sizeRef.current.viewport,
        sizeRef.current.image,
      );
    },
    [measure],
  );

  const applyScale = useCallback(
    (nextScale: number, preferPointer?: Point) => {
      measure();
      const { viewport, image } = sizeRef.current;
      if (preferPointer) {
        const result = zoomAtPointer({
          currentScale: scale,
          nextScale,
          pan,
          pointerInViewport: preferPointer,
          viewport,
          image,
        });
        setScale(result.scale);
        setPan(result.pan);
        return;
      }
      const s = nextScale;
      setScale(s);
      setPan(clampPan(pan, s, viewport, image));
    },
    [measure, pan, scale],
  );

  const doZoomIn = useCallback(() => {
    applyScale(zoomIn(scale));
  }, [applyScale, scale]);

  const doZoomOut = useCallback(() => {
    applyScale(zoomOut(scale));
  }, [applyScale, scale]);

  const doReset = useCallback(() => {
    const r = resetZoom();
    setScale(r.scale);
    setPan(r.pan);
  }, []);

  // Reset zoom / refine UI when lightbox closes or image changes.
  useEffect(() => {
    if (!open) {
      setShowRefine(false);
      setFeedback("");
      setBusy(false);
      setError(null);
      const r = resetZoom();
      setScale(r.scale);
      setPan(r.pan);
      setDragging(false);
      dragOrigin.current = null;
      return;
    }
    const r = resetZoom();
    setScale(r.scale);
    setPan(r.pan);
  }, [open, src, actions?.imageId]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      setPan((p) => reclampPan(scale, p));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, reclampPan, scale]);

  // Re-clamp when refine panel toggles available space.
  useEffect(() => {
    if (!open) return;
    // Wait a frame for layout after panel expand/collapse.
    const id = requestAnimationFrame(() => {
      setPan((p) => reclampPan(scale, p));
    });
    return () => cancelAnimationFrame(id);
  }, [showRefine, open, reclampPan, scale]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "textarea" ||
        tag === "input" ||
        target?.isContentEditable
      ) {
        if (e.key === "Escape") hide();
        return;
      }
      if (e.key === "Escape") {
        hide();
        return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        applyScale(zoomIn(scale));
        return;
      }
      if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        applyScale(zoomOut(scale));
        return;
      }
      if (e.key === "0") {
        e.preventDefault();
        doReset();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide, applyScale, scale, doReset]);

  if (!open || !src) return null;

  const applyRefine = async () => {
    if (!actions?.onRefine || !feedback.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await actions.onRefine(feedback.trim());
      setShowRefine(false);
      setFeedback("");
      hide();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refine failed");
    } finally {
      setBusy(false);
    }
  };

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const pointer = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    const next = e.deltaY < 0 ? zoomIn(scale) : zoomOut(scale);
    applyScale(next, pointer);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (scale <= 1) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragOrigin.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    measure();
    setPan(
      clampPan(
        { x: origin.panX + dx, y: origin.panY + dy },
        scale,
        sizeRef.current.viewport,
        sizeRef.current.image,
      ),
    );
  };

  const endDrag = (e: ReactPointerEvent) => {
    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    dragOrigin.current = null;
    setDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const cursor =
    scale > 1 ? (dragging ? "grabbing" : "grab") : "zoom-in";

  return (
    <div
      className="fixed inset-0 z-[var(--dc-z-toast)] flex flex-col items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      // Sits above any OverlayDialog (Story Bible...): that dialog must not take Esc/Tab meanwhile.
      data-overlay-above=""
      aria-label={title || "Image preview"}
      onClick={hide}
    >
      <div
        className="absolute left-4 top-4 z-[var(--dc-z-toast)] flex items-center gap-1 rounded-2xl bg-[var(--dc-panel)] p-1 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <ZoomBtn
          label="Zoom out"
          disabled={scale <= ZOOM_MIN}
          onClick={doZoomOut}
        >
          <Minus className="size-5" />
        </ZoomBtn>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-[4.5rem] items-center justify-center rounded-xl px-2 text-sm font-semibold text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
          title="Reset zoom to fit"
          aria-label={`Zoom ${formatZoomPercent(scale)}. Reset to fit`}
          onClick={doReset}
        >
          {formatZoomPercent(scale)}
        </button>
        <ZoomBtn
          label="Zoom in"
          disabled={scale >= ZOOM_MAX}
          onClick={doZoomIn}
        >
          <Plus className="size-5" />
        </ZoomBtn>
      </div>

      <button
        type="button"
        className="absolute right-4 top-4 z-[var(--dc-z-toast)] rounded-full bg-[var(--dc-panel)] p-2.5 text-[var(--dc-ink)] hover:bg-[var(--dc-panel-solid,#fff)]"
        aria-label="Close"
        onClick={hide}
      >
        <X className="size-6" />
      </button>

      <div
        ref={viewportRef}
        className={`relative flex w-full max-w-[92vw] items-center justify-center overflow-hidden rounded-lg ${
          actions ? "max-h-[58vh]" : "max-h-[85vh]"
        }`}
        style={{ height: actions ? "58vh" : "85vh", cursor }}
        onClick={(e) => e.stopPropagation()}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <img
          ref={imgRef}
          src={src}
          alt={title || "Full size"}
          draggable={false}
          className="h-auto max-h-full w-auto max-w-full select-none object-contain shadow-2xl"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
            transformOrigin: "center center",
            transition: dragging ? "none" : "transform 80ms ease-out",
          }}
          onLoad={() => {
            const r = resetZoom();
            setScale(r.scale);
            setPan(r.pan);
            requestAnimationFrame(() => measure());
          }}
        />
      </div>

      {actions && (
        <div
          className="mt-4 w-full max-w-2xl space-y-3 rounded-2xl bg-[var(--dc-panel)] p-3 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-stretch justify-center gap-2 sm:gap-3">
            {(actions.onSetMain || actions.isPrimary) && (
              <ActionBtn
                label={actions.isPrimary ? "Main" : "Set as main"}
                disabled={actions.isPrimary || busy || !actions.onSetMain}
                onClick={() => {
                  if (actions.isPrimary || !actions.onSetMain) return;
                  actions.onSetMain();
                  hide();
                }}
              >
                <Star
                  className={`size-5 ${actions.isPrimary ? "fill-amber-400 text-amber-500" : ""}`}
                />
              </ActionBtn>
            )}
            {actions.onUnlink && (
              <ActionBtn
                label="Unlink"
                disabled={busy}
                onClick={() => {
                  actions.onUnlink?.();
                  hide();
                }}
              >
                <Unlink className="size-5" />
              </ActionBtn>
            )}
            {actions.onRefine && (
              <ActionBtn
                label="Update / Refine"
                disabled={busy || actions.canRefine === false}
                onClick={() => setShowRefine((v) => !v)}
              >
                <PencilLine className="size-5" />
              </ActionBtn>
            )}
            {actions.onRemove && (
              <ActionBtn
                label="Remove"
                danger
                disabled={busy}
                onClick={() => {
                  actions.onRemove?.();
                  hide();
                }}
              >
                <Trash2 className="size-5" />
              </ActionBtn>
            )}
          </div>

          {showRefine && actions.onRefine && (
            <div className="space-y-2 border-t border-zinc-200 pt-3">
              <p className="text-sm text-[var(--dc-ink-muted)]">
                What to keep or change? You can see the full image above.
              </p>
              <VoiceTextarea
                aria-label="What to keep or change"
                fieldId="lightbox-refine-feedback"
                className="min-h-[5rem] w-full rounded-lg border border-zinc-300 px-3 py-2 text-base"
                placeholder="e.g. Keep the pose, make the scales greener…"
                value={feedback}
                onValueChange={(v) => setFeedback(v)}
                disabled={busy}
              />
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
                disabled={busy || !feedback.trim()}
                onClick={() => void applyRefine()}
              >
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : null}
                Apply refine
              </button>
              {error && <p className="text-sm text-[var(--dc-danger-fg)]">{error}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ZoomBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
      className="inline-flex size-11 items-center justify-center rounded-xl text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function ActionBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`inline-flex min-h-11 min-w-[5.5rem] flex-col items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-40 ${
        danger
          ? "bg-[var(--dc-danger-bg)] text-[var(--dc-danger-fg)] hover:bg-[var(--dc-danger-bg)]"
          : "bg-[var(--dc-tool-bar)] text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
      }`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}
