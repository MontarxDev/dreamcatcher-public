import type { SelectionActionId } from "@/domain/shell/selectionActions";

/**
 * Hover help (about a second on any option) in plain words for new and older
 * writers: what the option does and what happens to your text. Shown by the
 * app-wide TooltipHost through `data-tooltip`.
 */
export const ACTION_HELP: Record<SelectionActionId, string> = {
  comment: "Leave yourself a note on the selected text. Nothing in your story changes.",
  describe: "Write new description for what you selected (sights, sounds, feelings). Results appear as cards on the right; your text stays as it is until you choose Replace or Insert.",
  quickEdit: "Tell the AI one small change to make to the selection (for example “make it past tense”). You review it before anything changes.",
  relatedWords: "Find other words with the same meaning as the selected word. Pick one to swap it in.",
  rewrite: "Say the same thing in new words, at about the same length. You get suggestion cards to compare; your text stays until you pick one.",
  expand: "Make the selected passage longer: more detail, dialogue, a slower pace or the next beat. Your original stays until you pick a card.",
  visualize: "Make a picture of the selected scene. Nothing in your text changes.",
  feedback: "Get an editor’s notes on the selected passage. The AI comments; it does not change your text.",
  analyze: "Look for characters, places and facts in the selection to add to your Story Bible. You review everything first.",
  continuity: "Check the selection against your Story Bible and earlier chapters for mistakes (wrong names, eye colours, timeline). It only points them out.",
  brainstorm: "Get ideas related to the selection (names, plot twists, dialogue). Ideas land as cards; nothing is added to your story.",
};

/** Expand options: each one makes the passage LONGER in a different way. */
export const EXPAND_HELP: Record<string, string> = {
  "flesh-pacing": "Flesh out the pacing: adds the small in-between moments so the scene breathes instead of rushing. Makes the passage longer.",
  "add-dialogue": "Adds natural dialogue between the people already in the scene, using what your Story Bible says about them.",
  "slow-scene": "Slows the scene down: lingers on details, thoughts and reactions so an important moment lands harder. Good for big reveals.",
  "sensory-detail": "Adds what the characters see, hear, smell and feel in this moment, grounded in what your story already established.",
  "heighten-tension": "Raises the stakes and suspense in this passage without changing what happens.",
  "next-beat": "Continues the passage into the next small story moment. It will lead toward what comes next but never give away the next chapter.",
};

/** Rewrite options: same length, different wording. */
export const REWRITE_HELP: Record<string, string> = {
  rephrase: "Says the same thing in fresh words. Same meaning, same voice.",
  shorter: "Tightens the passage: cuts repetition and filler but keeps the key meaning.",
  "show-not-tell": "Turns summary (“she was angry”) into action, detail and dialogue the reader can see.",
  "more-inner-conflict": "Brings out the character’s doubts and mixed feelings in this passage.",
  "more-intense": "Turns up the emotion and stakes without going over the top.",
  "change-tone-pov": "Rewrites in a different tone or point of view (for example first person or a darker mood).",
  "author-style": "Rewrites in a distinctive literary style that fits the passage.",
};

export const DESCRIBE_HELP: Record<string, string> = {
  "five-senses": "Describes the selection using all five senses.",
  "visual-only": "Describes only what can be seen: light, colour, shape and movement.",
  emotional: "Describes the feelings and inner state behind the moment, without naming emotions bluntly.",
  "sensory-action": "Mixes sensory detail with physical action happening in the moment.",
  "related-words": "Lists other words with the same meaning, with a note on how each feels.",
};

export const BRAINSTORM_HELP: Record<string, string> = {
  dialogue: "Ideas for lines someone could say here, with a note on who says it and what they mean underneath.",
  characters: "Ideas for a new character: name, role and a hook you could add to the Story Bible.",
  "world-building": "Ideas for a rule or custom of your world and how it could show up on the page.",
  "plot-points": "Ideas for what could happen next and why it raises the stakes.",
  names: "Name ideas that fit your story’s world.",
  places: "Ideas for places your story could go.",
  objects: "Ideas for meaningful objects or items.",
  descriptions: "Ready-to-use images you could drop into your prose.",
  "something-else": "A surprising idea from a different angle that still fits your story.",
};
