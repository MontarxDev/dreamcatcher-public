import { useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import type { HistoryCard } from "@/domain/history/types";
import { usePromptLogStore } from "@/stores/promptLogStore";

/**
 * "Why did the AI write this?" (extras round): shows exactly what this
 * suggestion was given — the Story Bible facts, the passages around your
 * text, the instructions — so the writer can see where an idea came from.
 */
export function WhyAiButton({ card }: { card: HistoryCard }) {
  const [open, setOpen] = useState(false);
  if (card.status !== "complete" || card.kind === "image") return null;
  return (
    <>
      <button
        type="button"
        className="mt-1.5 inline-flex items-center gap-1 text-sm font-medium text-[var(--dc-accent-text)] hover:underline"
        data-testid="why-ai"
        data-tooltip="See exactly what the AI was given for this suggestion: Story Bible facts, nearby passages and instructions."
        onClick={() => setOpen(true)}
      >
        <HelpCircle className="size-4" aria-hidden /> Why did the AI write this?
      </button>
      {open && <WhyAiDialog card={card} onClose={() => setOpen(false)} />}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="mb-1.5 text-sm font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">{title}</h3>
      {children}
    </section>
  );
}

export function WhyAiDialog({ card, onClose }: { card: HistoryCard; onClose: () => void }) {
  const entry = usePromptLogStore((s) => s.entries[card.id]);
  const facts = card.chiclets.filter((c) => !card.removedChicletIds.includes(c.id));
  return (
    <OverlayDialog
      open
      onClose={onClose}
      titleId="dc-why-ai-title"
      panelClassName="flex max-h-[90vh] w-[min(94vw,64rem)] max-w-none flex-col rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-xl"
    >
      <header className="border-b border-[var(--dc-border)] px-5 py-3">
        <h2 id="dc-why-ai-title" className="dc-serif text-lg">Why did the AI write this?</h2>
        <p className="text-sm text-[var(--dc-ink-muted)]">{card.label}
          {entry ? " — this is everything it was given. Nothing else from your book was sent." : ""}</p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" data-testid="why-ai-body">
        <Section title="Story Bible facts it used">
          {facts.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {facts.map((c) => (
                <li key={c.id} className="rounded-full border border-[var(--dc-border)] px-2.5 py-0.5 text-sm">
                  {c.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">No Story Bible facts were sent with this one.</p>
          )}
        </Section>
        {entry ? (
          <>
            <Section title="Your request and the passages around it">
              <pre className="whitespace-pre-wrap break-words rounded-lg bg-[var(--dc-surface)] p-3 font-sans text-sm" data-testid="why-ai-request">
                {entry.request}
              </pre>
            </Section>
            {entry.bibleBlock ? (
              <Section title="Story Bible text, exactly as sent">
                <pre className="whitespace-pre-wrap break-words rounded-lg bg-[var(--dc-surface)] p-3 font-sans text-sm" data-testid="why-ai-bible">
                  {entry.bibleBlock}
                </pre>
              </Section>
            ) : null}
            <Section title="Instructions to the AI">
              <pre className="whitespace-pre-wrap break-words rounded-lg bg-[var(--dc-surface)] p-3 font-sans text-sm">{entry.system}</pre>
            </Section>
          </>
        ) : (
          <p className="text-sm" data-testid="why-ai-missing">
            The exact text is only kept for suggestions made since DreamCatcher was opened. Above are the Story Bible
            facts this one used.
          </p>
        )}
      </div>
      <footer className="flex justify-end border-t border-[var(--dc-border)] px-5 py-3">
        <button type="button" className="rounded-full bg-[var(--dc-accent)] px-4 py-1.5 text-sm font-medium text-[var(--dc-on-accent)]" onClick={onClose}>
          Close
        </button>
      </footer>
    </OverlayDialog>
  );
}
