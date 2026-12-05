# Onboarding intro, AI setup step, forward context, reader cards, POV change

Branch: `feat/onboarding-cards-pov` (off `fix/first-run-provider-and-expand-context`). No merge without the owner.

## 1. First-run intro
- New intro stage inside the tutorial dialog, before the slides: **logo** (SVG dreamcatcher builds itself:
  hoop draws, web weaves, beads + feathers drop, ~3.2 s) → fade → **dedication** (~3.5 s) → fade → slides.
- The dedication is no longer a slide; it lives in the intro. "Skip intro" button always visible; any key/click
  advances. `prefers-reduced-motion`: static finished logo, no movement, cross-fades only.
- Replay from Help replays the intro too.

## 2. "AI setup" tutorial step (after Welcome)
- Reads the Ollama status store (connected + installed models) and the Rust `hardware_probe` (RAM, VRAM/GPU, CPU).
- Pure `assessLocalAi(hw, ollama)` → `ready` (a local model is installed) | `capable` (no model, hardware can run
  one: ≥16 GB RAM, or ≥8 GB VRAM) | `weak` (below that / unknown).
- Not `ready` → provider picker (every provider the app already supports: Grok, OpenAI, Anthropic, Google Gemini,
  OpenRouter/custom via OpenAI-compatible) + API key field. Saving stores the key in the existing secret store and
  sets that provider + Hybrid/Cloud mode, so a straight-to-import user gets chapters, Story Bible fill and Match My
  Style.
- **Provider-agnostic import:** the manuscript route now carries the selected provider and its cheap model instead of
  hard-coding Grok (`grok-3-mini`). Consent copy names the real provider.

## 3. Forward context for Expand/Rewrite
- Manuscript context already reads the whole book; scoring now boosts the text right **after** the selection in the
  same chapter and the **next** chapter, so later-established facts (Harvest: the costume is revealed to be "a red
  speedo and a cape" in the paragraph after "Let's get you into your costume") reach the prompt. Story Bible block
  unchanged (mention-gated over selection + context).

## 4. Suggestion cards
- Rewrite/Expand/Describe cards drop the "Before" banner and the struck-out diff. They show a short preview
  (~20 words) of the new text. Click → large reader modal with the full text, Previous/Next across all sibling
  suggestion cards of the same run, and **Replace with this one** (runs that card's own Replace, then closes).

## 5. Too-big selection refusal
- Toast gets a **Show me the rules** action: opens the tutorial on the "Highlight → tools" step, which now states the
  limits (up to 1,500 words; not ~85% or more of a chapter). One shared copy constant for both.

## 6. Change point of view (whole story)
- Story tools → "Change point of view…" dialog: target POV (first, second, third limited, third omniscient), focal
  character (default: Story Bible protagonist), optional tense keep.
- Chunks: each chapter split into ≤ ~900-word clusters on paragraph boundaries; each request carries the previous
  cluster's last ~80 rewritten words (overlap for continuity) and a slim Story Bible block. Never the whole book.
- Progress bar + Cancel (AbortController). Result is a **preview** (per chapter, before/after); Apply takes a backup
  snapshot first (`backupBeforeRisky`), replaces chapter bodies, then rebuilds Match My Style from the new text and
  sets Bible POV fields (outline chapters/scenes `pov`, overview style note "Narrated in … by …").
- Chapters hidden from AI are skipped and left untouched.

## Risks / decisions
- POV via cloud costs credit; the dialog shows word count and request estimate before starting.
- Hardware thresholds are heuristics, shown honestly ("we think…") and always overridable.
- Sub-agent feature research was not run in this pass (no sub-agent tool in this session); listed as a follow-up.
