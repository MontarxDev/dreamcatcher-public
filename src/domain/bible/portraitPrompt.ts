/**
 * Portrait / species prompt helpers.
 * Visible prompts stay clean; anti-anthro constraints are API-only suffixes.
 */

import type { BibleCharacter } from "@/domain/bible/types";

const HUMAN_SPECIES_RE =
  /^(human|humans|person|people|man|woman|men|women|boy|girl|boys|girls|child|children)$/i;

const SPECIES_IMPLIES_HUMANOID_RE =
  /\b(humanoid|anthropomorphic|anthro|furry|human\s*hybrid|human[- ]?like)\b/i;

/** True when species is blank or clearly human (face/bust portrait framing OK). */
export function isHumanSpecies(species: string): boolean {
  const s = species.trim();
  if (!s) return true;
  return HUMAN_SPECIES_RE.test(s);
}

/** Species text itself requests humanoid / anthro / furry / human hybrid. */
export function speciesImpliesHumanoid(species: string): boolean {
  return SPECIES_IMPLIES_HUMANOID_RE.test(species.trim());
}

/**
 * Appearance explicitly requests anthropomorphic / bipedal humanoid form.
 */
export function appearanceAllowsAnthro(appearance: string): boolean {
  return /\b(anthropomorphic|anthro|bipedal|humanoid|furry)\b/i.test(
    appearance,
  );
}

/** Effective humanoid mode from toggle + species + appearance. */
export function effectiveHumanoidForm(
  character: Pick<
    BibleCharacter,
    "humanoidForm" | "species" | "appearance"
  >,
): boolean {
  if (character.humanoidForm) return true;
  if (speciesImpliesHumanoid(character.species)) return true;
  if (appearanceAllowsAnthro(character.appearance)) return true;
  return false;
}

/** @deprecated Prefer portraitHiddenConstraintSuffix — kept for older tests. */
export function nonHumanSpeciesConstraint(species: string): string {
  const s = species.trim();
  return [
    `Species: ${s}.`,
    `Depict accurately as a ${s} — full natural creature / animal anatomy for that species (including intentional hybrids when the species name is a hybrid).`,
    `Not bipedal anthropomorphic, not a humanoid bust, not furry-anthro, not human shoulders/hands/face layout, unless Appearance explicitly requests anthropomorphic/bipedal/humanoid.`,
  ].join(" ");
}

/** Light framing when species is human or empty (visible prompt only). */
export function humanPortraitFraming(): string {
  return "Character reference portrait, clear face and upper body, cinematic lighting.";
}

/**
 * Short hidden constraint suffix for the image API (not shown in the editable prompt).
 */
export function portraitHiddenConstraintSuffix(
  character: Pick<
    BibleCharacter,
    "humanoidForm" | "species" | "appearance"
  >,
): string {
  const species = character.species.trim();
  if (isHumanSpecies(species)) {
    return species
      ? ""
      : "Constraints: character reference portrait, clear face.";
  }
  if (effectiveHumanoidForm(character)) {
    return `Constraints: humanoid/anthro form OK for this species (${species || "creature"}).`;
  }
  return `Constraints: natural non-anthropomorphic creature anatomy for ${species}; no bipedal furry/anthro unless requested.`;
}

/** Merge visible user prompt with hidden API constraints. */
export function buildPortraitApiPrompt(
  visiblePrompt: string,
  character: Pick<
    BibleCharacter,
    "humanoidForm" | "species" | "appearance"
  >,
): string {
  const visible = visiblePrompt.trim();
  const suffix = portraitHiddenConstraintSuffix(character).trim();
  if (!suffix) return visible.slice(0, 4000);
  if (!visible) return suffix.slice(0, 4000);
  return `${visible}\n\n${suffix}`.slice(0, 4000);
}
