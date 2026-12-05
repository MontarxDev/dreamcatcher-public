import {
  cloneElement,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import { Button } from "@/components/ui/button";
import { AliasListInput } from "@/components/bible/AliasListInput";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { ImageRefEditor } from "@/components/images/ImageRefEditor";
import { PickImageDialog } from "@/components/images/PickImageDialog";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { softDeleteCharacter } from "@/domain/bible/bibleTrash";
import {
  collectCustomCharacterRoles,
  isAiFieldHidden,
  newEmptyCharacter,
  relationshipAiHiddenKey,
  toggleAiHiddenField,
  type BibleCharacter,
  type StoryBibleData,
} from "@/domain/bible/types";
import {
  defaultPortraitGenPrompt,
  buildPortraitApiPrompt,
  groupCharactersByRole,
  roleOptions,
} from "@/domain/bible/characterRoles";
import {
  assignPrimaryPortrait,
  clearPrimaryPortrait,
  setPrimaryPortrait,
  unlinkPortrait,
} from "@/domain/bible/portraitGallery";
import { generateCharacterPortrait } from "@/domain/bible/generateCharacterPortrait";
import { buildRefineImagePrompt } from "@/domain/images/types";
import {
  addRelationshipLink,
  listRelationshipLinksForDisplay,
  moveRelationshipLink,
  relationshipTargetLabel,
  removeRelationshipLink,
  reorderRelationshipLinks,
  updateRelationshipNote,
} from "@/domain/bible/relationshipLinks";
import { cn } from "@/lib/utils";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import type { LightboxActions } from "@/stores/lightboxStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useToastStore } from "@/stores/toastStore";
import { SuggestFieldButton } from "@/components/bible/SuggestFieldButton";
import { AiFieldHideToggle } from "@/components/bible/AiFieldHideToggle";
import { ProgressionsEditor } from "@/components/bible/ProgressionsEditor";
import { HideUntilChapterSelect } from "@/components/bible/ChapterGateEditors";
import {
  GripVertical,
  ImagePlus,
  Lock,
  LockOpen,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
  Unlink,
} from "lucide-react";

export function CharactersTab({
  characters,
  all,
  onChange,
}: {
  characters: BibleCharacter[];
  all: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
}) {
  const add = () => {
    // The first character of a story is almost always the Protagonist.
    onChange({
      ...all,
      characters: [
        ...all.characters,
        all.characters.length === 0
          ? newEmptyCharacter({ role: "Protagonist" })
          : newEmptyCharacter(),
      ],
    });
  };

  const update = (id: string, patch: Partial<BibleCharacter>) => {
    onChange({
      ...all,
      characters: all.characters.map((c) => {
        if (c.id !== id) return c;
        const next: BibleCharacter = { ...c, ...patch };
        if ("portraitDataUrl" in patch && patch.portraitDataUrl == null) {
          delete next.portraitDataUrl;
        }
        if ("portraitImageId" in patch && patch.portraitImageId == null) {
          delete next.portraitImageId;
        }
        return next;
      }),
    });
  };

  const remove = async (id: string) => {
    const character = all.characters.find((c) => c.id === id);
    if (!character) return;
    const name = character.name.trim() || "Unnamed character";
    if (character.protected) {
      useToastStore.getState().push(
        `${name} is protected. Unprotect it before deleting.`,
        "error",
      );
      return;
    }
    const ok = await requestConfirm(softDeleteCopy(name));
    if (!ok) return;
    const result = softDeleteCharacter(all, id);
    if (!result.ok) {
      useToastStore.getState().push(result.reason, "error");
      return;
    }
    onChange(result.data);
    useToastStore.getState().push(`Moved “${name}” to Recycling Bin`, "success");
  };

  const addCustomRole = (characterId: string, role: string) => {
    const trimmed = role.trim();
    if (!trimmed) return;
    const customCharacterRoles = collectCustomCharacterRoles(
      all.characters.map((c) =>
        c.id === characterId ? { ...c, role: trimmed } : c,
      ),
      [...all.customCharacterRoles, trimmed],
    );
    onChange({
      ...all,
      customCharacterRoles,
      characters: all.characters.map((c) =>
        c.id === characterId ? { ...c, role: trimmed } : c,
      ),
    });
  };

  const groups = groupCharactersByRole(characters);
  const options = roleOptions(all.customCharacterRoles);

  return (
    <div className="space-y-3">
      <Button type="button" onClick={add} className="gap-1">
        <Plus className="size-4" />
        Add Character
      </Button>
      {groups.map((group) => (
        <div key={group.role} className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            {group.role}
          </h3>
          {group.characters.map((c) => (
            <CharacterCard
              key={c.id}
              character={c}
              allCharacters={all.characters}
              roleOptions={options}
              onUpdate={(patch) => update(c.id, patch)}
              onRemove={() => void remove(c.id)}
              onAddCustomRole={(role) => addCustomRole(c.id, role)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function CharacterCard({
  character: c,
  allCharacters,
  roleOptions: options,
  onUpdate,
  onRemove,
  onAddCustomRole,
}: {
  character: BibleCharacter;
  allCharacters: BibleCharacter[];
  roleOptions: string[];
  onUpdate: (patch: Partial<BibleCharacter>) => void;
  onRemove: () => void;
  onAddCustomRole: (role: string) => void;
}) {
  const selectValue = options.includes(c.role) ? c.role : "Other";
  const [pickingOther, setPickingOther] = useState(selectValue === "Other");
  const [customRoleDraft, setCustomRoleDraft] = useState(
    selectValue === "Other" && c.role !== "Other" ? c.role : "",
  );
  const [dragTargetId, setDragTargetId] = useState<string | null>(null);
  const [dropOverId, setDropOverId] = useState<string | null>(null);

  useEffect(() => {
    if (!options.includes(c.role) || c.role === "Other") {
      setPickingOther(true);
      if (c.role !== "Other") setCustomRoleDraft(c.role);
    } else {
      setPickingOther(false);
    }
  }, [c.role, options]);

  const displayLinks = listRelationshipLinksForDisplay(c.relationshipLinks);
  const linkedIds = new Set(
    displayLinks.map((l) => l.targetId).filter(Boolean),
  );
  const relChoices = allCharacters
    .filter((other) => other.id !== c.id && !linkedIds.has(other.id))
    .sort((a, b) =>
      (a.name.trim() || "Unnamed").localeCompare(b.name.trim() || "Unnamed"),
    );
  const otherCastExists = allCharacters.some((other) => other.id !== c.id);

  const onRelDragStart = (targetId: string) => (e: DragEvent) => {
    setDragTargetId(targetId);
    e.dataTransfer.setData("text/plain", targetId);
    e.dataTransfer.effectAllowed = "move";
  };

  const onRelDrop = (toTargetId: string) => (e: DragEvent) => {
    e.preventDefault();
    const fromId = e.dataTransfer.getData("text/plain") || dragTargetId;
    setDragTargetId(null);
    setDropOverId(null);
    if (fromId == null || fromId === toTargetId) return;
    const fromIndex = displayLinks.findIndex((l) => l.targetId === fromId);
    const toIndex = displayLinks.findIndex((l) => l.targetId === toTargetId);
    if (fromIndex < 0 || toIndex < 0) return;
    onUpdate({
      relationshipLinks: reorderRelationshipLinks(
        c.relationshipLinks,
        fromIndex,
        toIndex,
      ),
    });
  };

  return (
    <div className="relative">
    <details className="rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 pr-9 font-medium [&::-webkit-details-marker]:hidden">
        <span className="inline-flex min-w-0 flex-1 items-center gap-2">
          {c.portraitImageId ? (
            <RepoImageThumb
              imageId={c.portraitImageId}
              alt=""
              imgClassName="size-7 rounded object-cover"
            />
          ) : null}
          <span className="min-w-0 truncate">
            {c.protected ? (
              <Lock
                className="mr-1 inline size-3.5 text-amber-600"
                aria-label="Protected"
              />
            ) : null}
            {c.name || "Unnamed"}
            <span className="ml-2 text-sm font-normal text-[var(--dc-ink-muted)]">
              · {c.role || "Other"}
            </span>
          </span>
        </span>
      </summary>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={c.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
          />
        </Field>
        <Field label="Aliases">
          <AliasListInput
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            placeholder="Comma-separated nicknames"
            value={c.aliases ?? []}
            onChange={(aliases) => onUpdate({ aliases })}
          />
        </Field>
        <Field label="Role">
          <select
            aria-label="Role"
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={pickingOther ? "Other" : selectValue}
            onChange={(e) => {
              const value = e.target.value;
              if (value === "Other") {
                setPickingOther(true);
                setCustomRoleDraft("");
                onUpdate({ role: "Other" });
              } else {
                setPickingOther(false);
                onUpdate({ role: value });
              }
            }}
          >
            {options.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          {pickingOther && (
            <div className="mt-2 flex gap-2">
              <input
                className="min-w-0 flex-1 rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                placeholder="Custom role name"
                value={customRoleDraft}
                onChange={(e) => setCustomRoleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onAddCustomRole(customRoleDraft);
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!customRoleDraft.trim()}
                onClick={() => onAddCustomRole(customRoleDraft)}
              >
                Add role
              </Button>
            </div>
          )}
        </Field>
        <Field
          label="Personality"
          trailing={
            <AiFieldHideToggle
              fieldLabel="personality"
              hidden={isAiFieldHidden(c.aiHiddenFields, "personality")}
              onToggle={() =>
                onUpdate({
                  aiHiddenFields: toggleAiHiddenField(
                    c.aiHiddenFields,
                    "personality",
                  ),
                })
              }
            />
          }
        >
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={c.personality}
            onChange={(e) => onUpdate({ personality: e.target.value })}
          />
        </Field>
        <Field label="Species / kind">
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            aria-label="Species or kind"
            placeholder="human, elf, dragon…"
            value={c.species}
            onChange={(e) => onUpdate({ species: e.target.value })}
          />
          <label className="mt-2 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={c.humanoidForm}
              onChange={(e) => onUpdate({ humanoidForm: e.target.checked })}
            />
            <span>
              <span className="font-medium">Humanoid form</span>
              <span className="block text-xs text-[var(--dc-ink-muted)]">
                Allow bipedal / anthro / furry body plan. Off = natural creature
                anatomy for non-human species.
              </span>
            </span>
          </label>
        </Field>
        <Field
          label="Appearance"
          trailing={
            <AiFieldHideToggle
              fieldLabel="appearance"
              hidden={isAiFieldHidden(c.aiHiddenFields, "appearance")}
              onToggle={() =>
                onUpdate({
                  aiHiddenFields: toggleAiHiddenField(
                    c.aiHiddenFields,
                    "appearance",
                  ),
                })
              }
            />
          }
        >
          <VoiceTextarea
            fieldId={`character-appearance-${c.id}`}
            className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={c.appearance}
            onValueChange={(v) => onUpdate({ appearance: v })}
          />
        </Field>
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            Relationships
          </p>
          <SuggestFieldButton
            target={{ kind: "characterRelationships", characterId: c.id }}
            isEmpty={c.relationshipLinks.length === 0}
            label={
              c.relationshipLinks.length === 0 ? "Suggest" : "Suggest more"
            }
          />
        </div>

        {displayLinks.length === 0 && (
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Pick a character to add a relationship.
          </p>
        )}

        {displayLinks.map((link, index) => {
          const targetName = relationshipTargetLabel(
            link.targetId,
            allCharacters,
          );
          const isGeneral = link.targetId === "";
          return (
            <details
              key={link.targetId || "general"}
              className={cn(
                "rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)]/60",
                dropOverId === link.targetId &&
                  "border-[var(--dc-accent)] bg-[var(--dc-accent)]/10",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                setDropOverId(link.targetId);
              }}
              onDragLeave={() => {
                setDropOverId((cur) =>
                  cur === link.targetId ? null : cur,
                );
              }}
              onDrop={onRelDrop(link.targetId)}
            >
              <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <span
                  role="button"
                  tabIndex={0}
                  draggable
                  title="Drag to reorder"
                  aria-label={`Drag to reorder ${targetName}`}
                  className="cursor-grab touch-none rounded p-0.5 text-[var(--dc-ink-muted)] hover:bg-[var(--dc-panel-solid,#fff)] active:cursor-grabbing"
                  onClick={(e) => e.preventDefault()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDragStart={onRelDragStart(link.targetId)}
                  onDragEnd={() => {
                    setDragTargetId(null);
                    setDropOverId(null);
                  }}
                >
                  <GripVertical className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {isGeneral ? "General notes" : targetName}
                </span>
                <span className="flex shrink-0 items-center gap-0.5">
                  <AiFieldHideToggle
                    fieldLabel="relationship note"
                    hidden={isAiFieldHidden(
                      c.aiHiddenFields,
                      relationshipAiHiddenKey(link.targetId),
                    )}
                    onToggle={() =>
                      onUpdate({
                        aiHiddenFields: toggleAiHiddenField(
                          c.aiHiddenFields,
                          relationshipAiHiddenKey(link.targetId),
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="px-1 text-xs text-[var(--dc-ink-muted)] hover:text-[var(--dc-ink)] disabled:opacity-30"
                    aria-label={`Move ${targetName} up`}
                    disabled={index === 0}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onUpdate({
                        relationshipLinks: moveRelationshipLink(
                          c.relationshipLinks,
                          link.targetId,
                          -1,
                        ),
                      });
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="px-1 text-xs text-[var(--dc-ink-muted)] hover:text-[var(--dc-ink)] disabled:opacity-30"
                    aria-label={`Move ${targetName} down`}
                    disabled={index === displayLinks.length - 1}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onUpdate({
                        relationshipLinks: moveRelationshipLink(
                          c.relationshipLinks,
                          link.targetId,
                          1,
                        ),
                      });
                    }}
                  >
                    ↓
                  </button>
                </span>
              </summary>

              <div className="space-y-2 border-t border-[var(--dc-border)] px-2.5 pb-2.5 pt-2">
                <VoiceTextarea
                  fieldId={`character-relationship-${c.id}-${link.targetId}`}
                  aria-label="Relationship notes"
                  className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2 py-1.5 text-sm"
                  placeholder={
                    isGeneral
                      ? "General relationship notes…"
                      : `How does ${c.name || "this character"} relate to ${targetName}?`
                  }
                  value={link.note}
                  onValueChange={(v) =>
                    onUpdate({
                      relationshipLinks: updateRelationshipNote(
                        c.relationshipLinks,
                        link.targetId,
                        v,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className="text-xs text-[var(--dc-danger-fg)] hover:underline"
                  onClick={() => {
                    void (async () => {
                      const ok = await requestConfirm({
                        title: "Remove this relationship?",
                        description: "The link and its note will be deleted.",
                        confirmLabel: "Remove",
                        mode: "generic",
                      });
                      if (!ok) return;
                      onUpdate({
                        relationshipLinks: removeRelationshipLink(
                          c.relationshipLinks,
                          link.targetId,
                        ),
                      });
                    })();
                  }}
                >
                  Remove
                </button>
              </div>
            </details>
          );
        })}

        {relChoices.length > 0 ? (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-[var(--dc-ink-muted)]">
              Add relationship to…
            </span>
            <select
              className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              value=""
              onChange={(e) => {
                const targetId = e.target.value;
                if (!targetId) return;
                onUpdate({
                  relationshipLinks: addRelationshipLink(
                    c.relationshipLinks,
                    targetId,
                  ),
                });
              }}
            >
              <option value="">Select a character…</option>
              {relChoices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name || "Unnamed"}
                  {o.role ? ` · ${o.role}` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : otherCastExists ? (
          <p className="text-xs text-[var(--dc-ink-muted)]">
            All other characters linked.
          </p>
        ) : null}
      </div>

      <ProgressionsEditor
        value={c.progressions}
        entryLabel={c.name || "Character"}
        onChange={(progressions) => onUpdate({ progressions })}
      />
      <HideUntilChapterSelect
        value={c.hiddenUntilDocumentId}
        entryLabel={c.name || "Character"}
        onChange={(hiddenUntilDocumentId) => onUpdate({ hiddenUntilDocumentId })}
      />

      <PortraitSection character={c} onUpdate={onUpdate} />

      <div className="mt-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={c.alwaysInclude}
            onChange={(e) => onUpdate({ alwaysInclude: e.target.checked })}
          />
          Always include in context
        </label>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Main cast roles always inject. Supporting cast injects when
          mentioned in the selection or recent prose, or when this is on.
        </p>
      </div>
    </details>
    {/* Sibling of <summary>, not inside it: a button nested in a summary is not keyboard/AT safe. */}
    <div className="absolute right-3 top-3">
        <CharacterRowMenu
          protected={c.protected}
          onToggleProtect={() => onUpdate({ protected: !c.protected })}
          onDelete={onRemove}
        />
    </div>
    </div>
  );
}

function CharacterRowMenu({
  protected: isProtected,
  onToggleProtect,
  onDelete,
}: {
  protected: boolean;
  onToggleProtect: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpen(false));

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
        aria-label="Character actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <AnchoredMenu
          ref={menuRef}
          anchorRef={rootRef}
          align="end"
          role="menu"
          focusFirst
          aria-label="Character actions"
          className="min-w-[11rem] rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] py-1 shadow-lg"
          onClick={(e) => e.stopPropagation()}
          onEscape={() => {
            setOpen(false);
            rootRef.current?.querySelector("button")?.focus();
          }}
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)]"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleProtect();
              setOpen(false);
            }}
          >
            {isProtected ? (
              <LockOpen className="size-3.5" />
            ) : (
              <Lock className="size-3.5" />
            )}
            {isProtected ? "Unprotect" : "Protect"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={isProtected}
            title={
              isProtected
                ? "Unprotect this character before deleting"
                : "Move to Recycling Bin"
            }
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--dc-danger-fg)] hover:bg-[var(--dc-danger-bg)] disabled:cursor-not-allowed disabled:opacity-40"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 className="size-3.5" />
            Move to Bin
          </button>
        </AnchoredMenu>
      )}
    </div>
  );
}

function PortraitSection({
  character: c,
  onUpdate,
}: {
  character: BibleCharacter;
  onUpdate: (patch: Partial<BibleCharacter>) => void;
}) {
  const [pickOpen, setPickOpen] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const addFromDataUrl = useImageRepoStore((s) => s.addFromDataUrl);

  const galleryIds =
    c.portraitImageIds?.length > 0
      ? c.portraitImageIds
      : c.portraitImageId
        ? [c.portraitImageId]
        : [];

  const assignNew = (imageId: string | undefined) => {
    if (!imageId) {
      onUpdate({
        ...clearPrimaryPortrait(c),
        portraitDataUrl: undefined,
      });
      return;
    }
    onUpdate({
      ...assignPrimaryPortrait(c, imageId),
      portraitDataUrl: undefined,
    });
  };

  const refineExtras = {
    species: c.species,
    name: c.name,
    humanoidForm: c.humanoidForm,
    appearance: c.appearance,
  };

  const refinePortrait = async (imageId: string, feedback: string) => {
    const images = useImageRepoStore.getState().images;
    const meta = images.find((i) => i.id === imageId);
    const previous =
      meta?.prompt?.trim() ||
      defaultPortraitGenPrompt(c);
    // Visible refine body only — apply constraints once at API call time.
    const refineBody = buildRefineImagePrompt(
      previous,
      feedback,
      refineExtras,
    );
    const apiPrompt = buildPortraitApiPrompt(refineBody, c);
    const url = await generateCharacterPortrait(apiPrompt);
    const saved = await addFromDataUrl({
      title: `${c.name || "Character"} portrait`,
      source: "refine",
      dataUrl: url,
      // Store visible prompt so re-refine does not stack Constraints.
      prompt: refineBody,
      parentId: imageId,
    });
    assignNew(saved.id);
  };

  const actionsFor = (imageId: string): LightboxActions => {
    const isPrimary = imageId === c.portraitImageId;
    return {
      imageId,
      isPrimary,
      onSetMain: isPrimary
        ? undefined
        : () =>
            onUpdate({
              ...setPrimaryPortrait(c, imageId),
              portraitDataUrl: undefined,
            }),
      onUnlink: () => {
        void (async () => {
          const ok = await requestConfirm({
            title: "Unlink this portrait?",
            description:
              "Removes the reference only. The image stays in the Image Repository.",
            confirmLabel: "Unlink",
            mode: "generic",
          });
          if (!ok) return;
          onUpdate({
            ...unlinkPortrait(c, imageId),
            portraitDataUrl: undefined,
          });
        })();
      },
      onRemove: () => {
        void (async () => {
          const ok = await requestConfirm({
            title: "Unlink this portrait?",
            description:
              "Removes the reference only. The image stays in the Image Repository.",
            confirmLabel: "Unlink",
            mode: "generic",
          });
          if (!ok) return;
          onUpdate({
            ...unlinkPortrait(c, imageId),
            portraitDataUrl: undefined,
          });
        })();
      },
      canRefine: true,
      onRefine: (feedback) => refinePortrait(imageId, feedback),
    };
  };

  return (
    <details className="mt-3 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)] p-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {c.portraitImageId ? (
          <RepoImageThumb
            imageId={c.portraitImageId}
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
        Portrait
        {galleryIds.length > 1 && (
          <span className="text-xs font-normal text-[var(--dc-ink-muted)]">
            · {galleryIds.length} images
          </span>
        )}
      </summary>

      <div className="mt-3 space-y-3">
        <ImageRefEditor
          imageId={c.portraitImageId}
          title={`${c.name || "Character"} portrait`}
          source="portrait"
          defaultPrompt={defaultPortraitGenPrompt(c)}
          toApiPrompt={(visible) => buildPortraitApiPrompt(visible, c)}
          refineExtras={refineExtras}
          onAssign={assignNew}
          onPickFromRepo={() => setPickOpen(true)}
          getLightboxActions={actionsFor}
        />

        {galleryIds.length > 0 && (
          <div className="rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-2">
            <button
              type="button"
              className="text-sm font-medium text-[var(--dc-ink-muted)] underline"
              onClick={() => setShowGallery((v) => !v)}
            >
              {showGallery ? "Hide" : "More"} portraits
              {` (${galleryIds.length})`}
            </button>
            {showGallery && (
              <div className="mt-2 flex flex-wrap gap-3">
                {galleryIds.map((id) => {
                  const isPrimary = id === c.portraitImageId;
                  return (
                    <div
                      key={id}
                      className={cn(
                        "w-[7.5rem] overflow-hidden rounded-lg border",
                        isPrimary
                          ? "border-[var(--dc-accent)] ring-1 ring-[var(--dc-accent)]"
                          : "border-[var(--dc-border)]",
                      )}
                    >
                      <RepoImageThumb
                        imageId={id}
                        alt={`${c.name || "Character"} portrait`}
                        className="w-full"
                        imgClassName="h-20 w-full object-cover"
                        lightboxActions={() => actionsFor(id)}
                      />
                      <div className="flex items-center justify-between gap-2 px-1 py-1">
                        {isPrimary ? (
                          <span
                            className="inline-flex size-9 items-center justify-center rounded-md text-amber-500"
                            title="Main portrait"
                            aria-label="Main portrait"
                          >
                            <Star className="size-5 fill-amber-400" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="inline-flex size-9 items-center justify-center rounded-md hover:bg-[var(--dc-hover-fill)]"
                            title="Set as main"
                            aria-label="Set as main"
                            onClick={() =>
                              onUpdate({
                                ...setPrimaryPortrait(c, id),
                                portraitDataUrl: undefined,
                              })
                            }
                          >
                            <Star className="size-5 text-[var(--dc-ink-muted)]" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="inline-flex size-9 items-center justify-center rounded-md text-[var(--dc-danger-fg)] hover:bg-[var(--dc-danger-bg)]"
                          title="Unlink from character"
                          aria-label="Unlink from character"
                          onClick={() => {
                            void (async () => {
                              const ok = await requestConfirm({
                                title: "Unlink this portrait?",
                                description:
                                  "Removes the reference only. The image stays in the Image Repository.",
                                confirmLabel: "Unlink",
                                mode: "generic",
                              });
                              if (!ok) return;
                              onUpdate({
                                ...unlinkPortrait(c, id),
                                portraitDataUrl: undefined,
                              });
                            })();
                          }}
                        >
                          <Unlink className="size-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <PickImageDialog
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        onPick={(imageId) => assignNew(imageId)}
        title="Pick portrait from Images"
      />
    </details>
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
