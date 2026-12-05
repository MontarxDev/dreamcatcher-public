import {
  cloneElement,
  Fragment,
  isValidElement,
  useId,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { AliasListInput } from "@/components/bible/AliasListInput";
import { AiFieldHideToggle } from "@/components/bible/AiFieldHideToggle";
import { HideUntilChapterSelect } from "@/components/bible/ChapterGateEditors";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { ImageRefEditor } from "@/components/images/ImageRefEditor";
import { PickImageDialog } from "@/components/images/PickImageDialog";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { softDeleteFaction } from "@/domain/bible/bibleTrash";
import { defaultFactionGenPrompt } from "@/domain/bible/characterRoles";
import {
  addFactionMember,
  removeFactionMember,
  setFactionRelation,
  type FactionRelation,
} from "@/domain/bible/factionLinks";
import {
  FACTION_TYPE_SUGGESTIONS,
  isAiFieldHidden,
  newEmptyFaction,
  toggleAiHiddenField,
  type BibleFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import { requestConfirm, softDeleteCopy } from "@/stores/confirmStore";
import { toast } from "@/stores/toastStore";
import { ImagePlus, Plus, Trash2, X } from "lucide-react";

const INPUT =
  "w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm";
const TYPE_LIST_ID = "dc-faction-type-suggestions";

/**
 * Story Bible Factions tab: guilds, companies, orders, houses, crews…
 * Same card chrome as Characters / World so it follows every theme.
 */
export function FactionsTab({
  factions,
  all,
  onChange,
}: {
  /** Cards to show (search-filtered). */
  factions: BibleFaction[];
  all: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
}) {
  const add = () => {
    onChange({ ...all, factions: [...all.factions, newEmptyFaction()] });
  };

  const update = (id: string, patch: Partial<BibleFaction>) => {
    onChange({
      ...all,
      factions: all.factions.map((f) => {
        if (f.id !== id) return f;
        const next: BibleFaction = { ...f, ...patch };
        if ("aliases" in patch && !patch.aliases?.length) delete next.aliases;
        if ("referenceImageId" in patch && patch.referenceImageId == null) {
          delete next.referenceImageId;
        }
        return next;
      }),
    });
  };

  const remove = async (f: BibleFaction) => {
    const name = f.name.trim() || "Unnamed faction";
    const ok = await requestConfirm(softDeleteCopy(name));
    if (!ok) return;
    onChange(softDeleteFaction(all, f.id));
    toast(`Moved “${name}” to Recycling Bin`, "success");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={add} className="gap-1">
          <Plus className="size-4" />
          Add Faction
        </Button>
        <p className="min-w-0 flex-1 text-xs text-[var(--dc-ink-muted)]">
          Guilds, companies, orders, houses, crews… AI tools only see a faction
          when it (or one of its members) is named near your text.
        </p>
      </div>
      <datalist id={TYPE_LIST_ID}>
        {FACTION_TYPE_SUGGESTIONS.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {all.factions.length === 0 && (
        <p className="rounded-xl border border-dashed border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4 text-sm text-[var(--dc-ink-muted)]">
          No factions yet. Add one, or let chapter updates suggest group names
          they find (they land here instead of World).
        </p>
      )}
      {all.factions.length > 0 && factions.length === 0 && (
        <p className="text-sm text-[var(--dc-ink-muted)]">No factions match the search.</p>
      )}
      {factions.map((f) => (
        <FactionCard
          key={f.id}
          faction={f}
          all={all}
          onUpdate={(patch) => update(f.id, patch)}
          onChangeData={onChange}
          onRemove={() => void remove(f)}
        />
      ))}
    </div>
  );
}

function FactionCard({
  faction: f,
  all,
  onUpdate,
  onChangeData,
  onRemove,
}: {
  faction: BibleFaction;
  all: StoryBibleData;
  onUpdate: (patch: Partial<BibleFaction>) => void;
  onChangeData: (data: StoryBibleData) => void;
  onRemove: () => void;
}) {
  const label = f.name.trim() || "Unnamed faction";
  const byChar = new Map(all.characters.map((c) => [c.id, c]));
  const byFaction = new Map(all.factions.map((x) => [x.id, x]));
  const members = f.memberIds.map((id) => byChar.get(id)).filter((c) => c != null);
  const memberChoices = all.characters
    .filter((c) => !f.memberIds.includes(c.id))
    .sort((a, b) => (a.name.trim() || "Unnamed").localeCompare(b.name.trim() || "Unnamed"));
  const linked = new Set([...f.allyIds, ...f.rivalIds]);
  const factionChoices = all.factions
    .filter((x) => x.id !== f.id && !linked.has(x.id))
    .sort((a, b) => (a.name.trim() || "Unnamed").localeCompare(b.name.trim() || "Unnamed"));

  const relate = (otherId: string, rel: FactionRelation | null) =>
    onChangeData(setFactionRelation(all, f.id, otherId, rel));

  return (
    <div className="relative">
    <details
      className="rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm"
      data-testid={`faction-card-${f.id}`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 pr-9 font-medium [&::-webkit-details-marker]:hidden">
        <span className="inline-flex min-w-0 flex-1 items-center gap-2">
          {f.referenceImageId ? (
            <RepoImageThumb
              imageId={f.referenceImageId}
              alt=""
              className="pointer-events-none"
              imgClassName="size-7 rounded object-cover"
              enableLightbox={false}
            />
          ) : null}
          <span className="min-w-0 truncate">
            {label}
            {f.type.trim() ? (
              <span className="ml-2 text-sm font-normal text-[var(--dc-ink-muted)]">
                · {f.type.trim()}
              </span>
            ) : null}
            {members.length > 0 ? (
              <span className="ml-2 text-sm font-normal text-[var(--dc-ink-muted)]">
                · {members.length} member{members.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </span>
        </span>
      </summary>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input
            className={INPUT}
            aria-label={`Name of ${label}`}
            value={f.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
          />
        </Field>
        <Field label="Aliases">
          <AliasListInput
            className={INPUT}
            aria-label={`Aliases for ${label}`}
            placeholder="Comma-separated, e.g. the Guild"
            value={f.aliases ?? []}
            onChange={(aliases) =>
              onUpdate(aliases.length ? { aliases } : { aliases: undefined })
            }
          />
        </Field>
        <Field label="Type">
          <input
            className={INPUT}
            aria-label={`Type of ${label}`}
            list={TYPE_LIST_ID}
            placeholder="guild, company, order, house…"
            value={f.type}
            onChange={(e) => onUpdate({ type: e.target.value })}
          />
        </Field>
        <div className="hidden sm:block" aria-hidden />
        <Field
          label="Description"
          trailing={
            <AiFieldHideToggle
              fieldLabel="description"
              hidden={isAiFieldHidden(f.aiHiddenFields, "description")}
              onToggle={() =>
                onUpdate({ aiHiddenFields: toggleAiHiddenField(f.aiHiddenFields, "description") })
              }
            />
          }
        >
          <VoiceTextarea
            fieldId={`bible-faction-description-${f.id}`}
            aria-label={`Description of ${label}`}
            className={`min-h-[4rem] ${INPUT}`}
            placeholder="Who they are, what they control…"
            value={f.description}
            onValueChange={(v) => onUpdate({ description: v })}
          />
        </Field>
        <Field
          label="Goals"
          trailing={
            <AiFieldHideToggle
              fieldLabel="goals"
              hidden={isAiFieldHidden(f.aiHiddenFields, "goals")}
              onToggle={() =>
                onUpdate({ aiHiddenFields: toggleAiHiddenField(f.aiHiddenFields, "goals") })
              }
            />
          }
        >
          <VoiceTextarea
            fieldId={`bible-faction-goals-${f.id}`}
            aria-label={`Goals of ${label}`}
            className={`min-h-[4rem] ${INPUT}`}
            placeholder="What they want"
            value={f.goals}
            onValueChange={(v) => onUpdate({ goals: v })}
          />
        </Field>
      </div>
      <HideUntilChapterSelect
        value={f.hiddenUntilDocumentId}
        entryLabel={label}
        onChange={(hiddenUntilDocumentId) => onUpdate({ hiddenUntilDocumentId })}
      />

      <div className="mt-3 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
          Members
        </p>
        {members.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {members.map((c) => (
              <Chip
                key={c.id}
                text={c.name.trim() || "Unnamed"}
                removeLabel={`Remove ${c.name.trim() || "Unnamed"} from ${label}`}
                onRemove={() => onChangeData(removeFactionMember(all, f.id, c.id))}
              />
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[var(--dc-ink-muted)]">
            {all.characters.length
              ? "Pick characters who belong to this faction."
              : "Add Character cards first, then link them here."}
          </p>
        )}
        {memberChoices.length > 0 && (
          <select
            className={INPUT}
            aria-label={`Add member to ${label}`}
            value=""
            onChange={(e) => {
              if (e.target.value) onChangeData(addFactionMember(all, f.id, e.target.value));
            }}
          >
            <option value="">Select a character…</option>
            {memberChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name.trim() || "Unnamed"}
                {c.role ? ` · ${c.role}` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(["ally", "rival"] as const).map((rel) => {
          const ids = rel === "ally" ? f.allyIds : f.rivalIds;
          const linkedFactions = ids.map((id) => byFaction.get(id)).filter((x) => x != null);
          const word = rel === "ally" ? "ally" : "rival";
          return (
            <div key={rel} className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                {rel === "ally" ? "Allies" : "Rivals"}
              </p>
              {linkedFactions.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {linkedFactions.map((x) => (
                    <Chip
                      key={x.id}
                      text={x.name.trim() || "Unnamed faction"}
                      removeLabel={`Remove ${word} ${x.name.trim() || "Unnamed faction"} from ${label}`}
                      onRemove={() => relate(x.id, null)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--dc-ink-muted)]">None yet.</p>
              )}
              {factionChoices.length > 0 && (
                <select
                  className={INPUT}
                  aria-label={`Add ${word} of ${label}`}
                  value=""
                  onChange={(e) => {
                    if (e.target.value) relate(e.target.value, rel);
                  }}
                >
                  <option value="">Select a faction…</option>
                  {factionChoices.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name.trim() || "Unnamed faction"}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
        Allies and rivals are linked both ways.
      </p>

      <EmblemSection faction={f} label={label} onUpdate={onUpdate} />
    </details>
    {/* Sibling of <summary> (not nested inside it) so it is a clean tab stop. */}
    <div className="absolute right-3 top-3">
        <button
          type="button"
          aria-label={`Move ${label} to Recycling Bin`}
          title="Move to Recycling Bin"
          className="dc-icon-btn-sm hover:bg-[var(--dc-hover-fill)]"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
        >
          <Trash2 className="size-4 text-[var(--dc-danger-fg)]" />
        </button>
    </div>
    </div>
  );
}

function EmblemSection({
  faction: f,
  label,
  onUpdate,
}: {
  faction: BibleFaction;
  label: string;
  onUpdate: (patch: Partial<BibleFaction>) => void;
}) {
  const [pickOpen, setPickOpen] = useState(false);
  return (
    <details className="mt-3 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)] p-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {f.referenceImageId ? (
          <RepoImageThumb
            imageId={f.referenceImageId}
            alt=""
            className="pointer-events-none"
            imgClassName="size-8 rounded object-cover"
            enableLightbox={false}
          />
        ) : (
          <span className="flex size-8 items-center justify-center rounded bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink-muted)]">
            <ImagePlus className="size-4" />
          </span>
        )}
        Emblem / reference image
      </summary>
      <div className="mt-3">
        <ImageRefEditor
          imageId={f.referenceImageId}
          title={`${label} emblem`}
          source="location"
          defaultPrompt={defaultFactionGenPrompt(f)}
          refineExtras={{ name: f.name }}
          onAssign={(imageId) => onUpdate({ referenceImageId: imageId })}
          onPickFromRepo={() => setPickOpen(true)}
        />
      </div>
      <PickImageDialog
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        onPick={(imageId) => onUpdate({ referenceImageId: imageId })}
        title="Pick faction emblem"
      />
    </details>
  );
}

function Chip({
  text,
  removeLabel,
  onRemove,
}: {
  text: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <li className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--dc-surface)] py-0.5 pl-2.5 pr-1 text-sm text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)]">
      <span className="min-w-0 truncate">{text}</span>
      <button
        type="button"
        aria-label={removeLabel}
        title="Remove"
        className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
        onClick={onRemove}
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}

function Field({
  label,
  children,
  trailing,
}: {
  label: string;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  const labelId = useId();
  // The caption is not a <label> (the trailing eye button must stay outside it), so
  // tie it to the control by id: a lone control gets aria-labelledby, and a field with
  // several controls (select + custom input) is announced as a labelled group.
  const single =
    isValidElement<{ "aria-label"?: string; "aria-labelledby"?: string }>(children) &&
    children.type !== Fragment &&
    !children.props["aria-label"] &&
    !children.props["aria-labelledby"];
  return (
    // The trailing control (hide-from-AI eye) sits AFTER the field in DOM/tab order and is
    // placed top-right with CSS, so Tab goes field -> field, not toggle -> field.
    <div className="relative block text-sm">
      <div className="mb-1 flex min-h-[var(--dc-control-sm,1.75rem)] items-center gap-1 text-xs font-medium text-[var(--dc-ink-muted)]">
        <span id={labelId} className="min-w-0 flex-1">
          {label}
        </span>
      </div>
      {single ? (
        cloneElement(children as React.ReactElement<{ "aria-labelledby"?: string }>, {
          "aria-labelledby": labelId,
        })
      ) : (
        <div role="group" aria-labelledby={labelId}>
          {children}
        </div>
      )}
      {trailing ? <div className="absolute right-0 top-0">{trailing}</div> : null}
    </div>
  );
}
