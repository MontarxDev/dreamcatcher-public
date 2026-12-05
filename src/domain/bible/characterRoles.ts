import {
  PRESET_CHARACTER_ROLES,
  isPresetCharacterRole,
  type BibleCharacter,
} from "@/domain/bible/types";
import {
  humanPortraitFraming,
  isHumanSpecies,
} from "@/domain/bible/portraitPrompt";

export {
  appearanceAllowsAnthro,
  buildPortraitApiPrompt,
  effectiveHumanoidForm,
  humanPortraitFraming,
  isHumanSpecies,
  nonHumanSpeciesConstraint,
  portraitHiddenConstraintSuffix,
  speciesImpliesHumanoid,
} from "@/domain/bible/portraitPrompt";

function roleSortKey(role: string): { group: number; label: string } {
  const idx = PRESET_CHARACTER_ROLES.indexOf(
    role as (typeof PRESET_CHARACTER_ROLES)[number],
  );
  if (idx >= 0) return { group: idx, label: role };
  if (role === "Other" || !role.trim()) {
    return { group: 1000, label: role || "Other" };
  }
  // Custom roles after presets, before Other
  return { group: 500, label: role };
}

/** Stable sort: preset order → custom A–Z → Other. */
export function sortCharactersByRole(
  characters: BibleCharacter[],
): BibleCharacter[] {
  return [...characters].sort((a, b) => {
    const ka = roleSortKey(a.role);
    const kb = roleSortKey(b.role);
    if (ka.group !== kb.group) return ka.group - kb.group;
    if (ka.group === 500) {
      const byRole = ka.label.localeCompare(kb.label);
      if (byRole !== 0) return byRole;
    }
    return a.name.localeCompare(b.name);
  });
}

export type CharacterRoleGroup = {
  role: string;
  characters: BibleCharacter[];
};

/** Group already-sorted (or unsorted) characters by role for section headers. */
export function groupCharactersByRole(
  characters: BibleCharacter[],
): CharacterRoleGroup[] {
  const sorted = sortCharactersByRole(characters);
  const groups: CharacterRoleGroup[] = [];
  for (const c of sorted) {
    const role = c.role.trim() || "Other";
    const last = groups[groups.length - 1];
    if (last && last.role === role) {
      last.characters.push(c);
    } else {
      groups.push({ role, characters: [c] });
    }
  }
  return groups;
}

export function defaultLocationGenPrompt(location: {
  name: string;
  notes: string;
}): string {
  const bits = [
    `Visualize this story location as a clear reference image: ${location.name.trim() || "unnamed place"}.`,
  ];
  if (location.notes.trim()) {
    bits.push(`Details: ${location.notes.trim()}`);
  }
  bits.push(
    "Atmospheric, coherent setting suitable as a location reference for a novel.",
  );
  return bits.join(" ").slice(0, 2000);
}

export function defaultFactionGenPrompt(faction: {
  name: string;
  type: string;
  description: string;
}): string {
  const name = faction.name.trim() || "unnamed faction";
  const type = faction.type.trim();
  const bits = [
    `Design an emblem / banner for this story faction: ${name}${type ? ` (${type})` : ""}.`,
  ];
  if (faction.description.trim()) {
    bits.push(`Details: ${faction.description.trim()}`);
  }
  bits.push("Clean heraldic reference image suitable for a novel's Story Bible.");
  return bits.join(" ").slice(0, 2000);
}

/** Visible generation prompt only — no anti-furry essay (those go in API suffix). */
export function defaultPortraitGenPrompt(character: BibleCharacter): string {
  const bits = [
    character.name.trim() || "Unnamed character",
    character.role.trim() ? `(${character.role.trim()})` : "",
  ];
  const species = character.species.trim();
  const appearance = character.appearance.trim();

  if (species) {
    bits.push(`Species: ${species}.`);
  }
  if (isHumanSpecies(species)) {
    bits.push(humanPortraitFraming());
  }
  if (appearance) {
    bits.push(appearance);
  }
  return bits.join(" ").replace(/\s+/g, " ").trim();
}

export function roleOptions(
  customRoles: string[],
): string[] {
  const customs = customRoles
    .map((r) => r.trim())
    .filter((r) => r && !isPresetCharacterRole(r))
    .sort((a, b) => a.localeCompare(b));
  return [...PRESET_CHARACTER_ROLES, ...customs, "Other"];
}
