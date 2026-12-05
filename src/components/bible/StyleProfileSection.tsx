import { useState } from "react";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  addStyleSample,
  buildProfileFromSamples,
  removeStyleSample,
  scorePassage,
} from "@/domain/style/fromSamples";
import {
  describeProfile,
  formatCloseness,
  MAX_STYLE_SAMPLES,
  newStyleSample,
  type StyleProfile,
} from "@/domain/style/profile";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";

export function StyleProfileSection({
  data,
  onChange,
}: {
  data: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
}) {
  const profile = data.styleProfile;
  const globalDefault = useSettingsStore((s) => s.styleProfileDefault);
  const setGlobalDefault = useSettingsStore((s) => s.setStyleProfileDefault);
  const documents = useProjectStore((s) => s.documents);
  const [draft, setDraft] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [passage, setPassage] = useState("");
  const [report, setReport] = useState<string[] | null>(null);

  const write = (next: StyleProfile | null) => onChange({ ...data, styleProfile: next });

  const patch = (partial: Partial<StyleProfile>) => {
    if (!profile) return;
    const next: StyleProfile = { ...profile, ...partial };
    if (!next.summaryEdited) next.summary = describeProfile(next);
    write(next);
  };

  const addText = (title: string, text: string, source: "paste" | "chapter", id?: string) => {
    const sample = newStyleSample({ title, text, source, chapterId: id });
    const result = addStyleSample(profile, sample);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    write(result.profile);
  };

  const chapters = documents.filter((d) => d.kind !== "folder" && !d.deletedAt);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--dc-border)] p-3">
      <div>
        <h3 className="font-medium">Match My Style</h3>
        <p className="mt-1 text-xs leading-snug text-[var(--dc-ink-muted)]">
          Add 1 to 5 samples. DreamCatcher measures them on this computer and
          saves one profile for this project.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={Boolean(profile?.enabled)}
          disabled={!profile}
          onChange={(e) => patch({ enabled: e.target.checked })}
        />
        Use this profile when a tool’s “Use my style” switch is on
      </label>

      <div className="space-y-2">
        {(profile?.samples ?? []).map((sample) => (
          <div key={sample.id} className="flex items-start justify-between gap-2 text-sm">
            <div>
              <p className="font-medium">{sample.title}</p>
              <p className="line-clamp-2 text-xs text-[var(--dc-ink-muted)]">{sample.text}</p>
            </div>
            <button
              type="button"
              className="shrink-0 text-xs text-[var(--dc-ink-muted)] underline-offset-2 hover:underline"
              onClick={() => profile && write(removeStyleSample(profile, sample.id))}
            >
              Remove
            </button>
          </div>
        ))}
        <p className="text-xs text-[var(--dc-ink-muted)]">
          {(profile?.samples.length ?? 0)} of {MAX_STYLE_SAMPLES} samples
        </p>
      </div>

      <label className="block text-xs font-medium text-[var(--dc-ink-muted)]">
        Paste a sample
        <textarea
          className="mt-1 min-h-[4.5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm text-[var(--dc-ink)]"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="A passage in your own voice"
        />
      </label>
      <button
        type="button"
        className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
        onClick={() => {
          addText("Pasted sample", draft, "paste");
          setDraft("");
        }}
      >
        Add pasted sample
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className="rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm"
          value={chapterId}
          onChange={(e) => setChapterId(e.target.value)}
          aria-label="Chapter to sample"
        >
          <option value="">Choose a chapter</option>
          {chapters.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.title || "Untitled"}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
          onClick={() => {
            const doc = chapters.find((d) => d.id === chapterId);
            if (!doc) {
              toast("Choose a chapter first.", "error");
              return;
            }
            addText(doc.title || "Chapter", htmlToPlain(doc.body ?? ""), "chapter", doc.id);
          }}
        >
          Add chapter
        </button>
      </div>

      {profile && (
        <>
          <label className="block text-xs font-medium text-[var(--dc-ink-muted)]">
            In plain words
            <textarea
              className="mt-1 min-h-[5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm text-[var(--dc-ink)]"
              value={profile.summary}
              onChange={(e) => write({ ...profile, summary: e.target.value, summaryEdited: true })}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-[var(--dc-ink-muted)]">
              Person
              <select
                className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
                value={profile.pov}
                onChange={(e) => patch({ pov: e.target.value as StyleProfile["pov"] })}
              >
                {["first", "second", "third", "mixed", "unknown"].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--dc-ink-muted)]">
              Tense
              <select
                className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
                value={profile.tense}
                onChange={(e) => patch({ tense: e.target.value as StyleProfile["tense"] })}
              >
                {["past", "present", "mixed", "unknown"].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            {(
              [
                ["avgSentenceWords", "Average sentence length"],
                ["sentenceLengthSd", "Sentence variation"],
                ["dialogueRatio", "Dialogue ratio (0–1)"],
                ["avgParagraphWords", "Average paragraph length"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="text-xs text-[var(--dc-ink-muted)]">
                {label}
                <input
                  type="number"
                  step="0.1"
                  className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
                  value={profile[key]}
                  onChange={(e) => patch({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
            <label className="text-xs text-[var(--dc-ink-muted)]">
              Reading grade
              <input
                type="number"
                step="0.1"
                className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
                value={profile.readingGrade ?? ""}
                onChange={(e) =>
                  patch({ readingGrade: e.target.value === "" ? null : Number(e.target.value) })
                }
              />
            </label>
          </div>
          <label className="block text-xs text-[var(--dc-ink-muted)]">
            Signature words
            <input
              className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
              value={profile.signatureWords.join(", ")}
              onChange={(e) =>
                patch({
                  signatureWords: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </label>
          <label className="block text-xs text-[var(--dc-ink-muted)]">
            Signature phrases
            <input
              className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
              value={profile.signaturePhrases.join(", ")}
              onChange={(e) =>
                patch({
                  signaturePhrases: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </label>
          <label className="block text-xs text-[var(--dc-ink-muted)]">
            Words to avoid
            <input
              className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm text-[var(--dc-ink)]"
              value={profile.avoidWords.join(", ")}
              onChange={(e) =>
                patch({
                  avoidWords: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
              onClick={() => write(buildProfileFromSamples(profile.samples, profile))}
            >
              Rebuild from samples
            </button>
            <button
              type="button"
              className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
              onClick={() => {
                setGlobalDefault(structuredClone(profile));
                toast("Saved as the global style default", "success");
              }}
            >
              Save as global default
            </button>
            <button
              type="button"
              className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium disabled:opacity-40"
              disabled={!globalDefault}
              onClick={() => globalDefault && write(structuredClone(globalDefault))}
            >
              Use global default
            </button>
          </div>

          <div className="space-y-2 border-t border-[var(--dc-border)] pt-3">
            <p className="text-sm font-medium">How close?</p>
            <textarea
              className="min-h-[4.5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              value={passage}
              onChange={(e) => setPassage(e.target.value)}
              placeholder="Paste a generated passage"
              aria-label="Passage to score"
            />
            <button
              type="button"
              className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
              onClick={() => {
                if (!passage.trim()) {
                  toast("Paste a passage to measure.", "error");
                  return;
                }
                setReport(formatCloseness(scorePassage(passage, profile)));
              }}
            >
              Measure this passage
            </button>
            {report && (
              <ul className="space-y-1 text-xs leading-snug text-[var(--dc-ink)]">
                {report.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
