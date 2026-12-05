import { create } from "zustand";

/**
 * Which history card owns the inline Preview (at most one), and the last
 * "Preview closed" notice when the app closed it for the writer.
 */
export type PreviewCloseReason = "chapter-closed" | "reloaded" | "source-changed";

export const PREVIEW_CLOSED_MESSAGES: Record<PreviewCloseReason, string> = {
  "chapter-closed": "Preview closed when you left the chapter — original kept",
  reloaded: "Preview closed — the chapter was reloaded",
  "source-changed": "Preview closed — the original text was edited",
};

/** `at`: Date.now() when it closed (cards only show fresh notices). */
type Notice = { ownerId: string; message: string; seq: number; at: number };

/** A card mounting later (History reopened) doesn't replay older notices. */
export const PREVIEW_NOTICE_FRESH_MS = 5000;

type State = {
  ownerId: string | null;
  notice: Notice | null;
};

export const useRewritePreviewStore = create<State>(() => ({ ownerId: null, notice: null }));

let seq = 0;

export function notePreviewShown(ownerId: string | null): void {
  useRewritePreviewStore.setState({ ownerId });
}

/** Writer pressed Clear (or showed another Preview): no notice needed. */
export function notePreviewCleared(): void {
  useRewritePreviewStore.setState({ ownerId: null });
}

/** The app closed the Preview (chapter left, reload, original edited). */
export function notePreviewClosed(reason: PreviewCloseReason, owner?: string | null): void {
  const { ownerId } = useRewritePreviewStore.getState();
  if (!ownerId || (owner !== undefined && owner !== ownerId)) return;
  seq += 1;
  useRewritePreviewStore.setState({
    ownerId: null,
    notice: { ownerId, message: PREVIEW_CLOSED_MESSAGES[reason], seq, at: Date.now() },
  });
}
