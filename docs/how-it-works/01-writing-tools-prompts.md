# Writing tools — exhaustive prompt catalog

Companion to root [`HOW-IT-WORKS.md`](../../HOW-IT-WORKS.md). Every writing-tool system string, preset table, default, and apply rule.

---

## Shared pipeline

**File:** `src/domain/history/runGeneration.ts`

- Bible block (optional) + `\n\nUser request: ` + tool user prompt  
- Default system if omitted: `You are a fiction writing assistant. Write vivid, coherent prose.`  
- Bible on + no custom system → appends honor Story Bible continuity hint  
- Multi-card: prebuild `bibleContext` once  

**Selection window:** first **1200** words · soft-warn ≥**6000** · slim Bible ≥**400** words  

---

## Write

| | |
|--|--|
| Domain | `src/domain/tools/runWrite.ts`, `toneShiftPrompt.ts`, `writeSettingsLogic.ts` |
| Settings | `writeSettings` · persist `dreamcatcher.write-settings` |
| System (Auto/Guided/Continue) | `WRITE_SYSTEM_PROMPT` — vivid prose only; seamless continue; honor Chapter Continuity + series; match craft profile |
| System (Restyle) | Fiction rewriting assistant; return only restyled prose; preserve plot |

### Defaults

| Key | Default |
|-----|---------|
| cardCount | 3 (1–5) |
| lengthPreset | 150 (50 / 150 / 300 / custom 40–600) |
| creativity | 0.7 → temp `0.3 + c×0.7` |
| proseMode | muse-1.5 (Literary) |
| keyDetailsEnabled | true |
| useStoryBible | true |
| lookback | 1800 words |
| maxTokens | `max(120, round(targetWords × 2.2))` |

### User stack

1. `proseModeInstruction(mode)`  
2. Creativity line  
3. Target length  
4. Optional key details  
5. Optional variant i of N  
6. Mode: Auto | Guided | Tone Continue  
7. Prior-book block  
8. Chapter Continuity  
9. Recent prose `"""…"""` or empty-doc opening  

### Prose mode craft (persist ids)

| Id | UI | Craft focus |
|----|-----|-------------|
| muse-1.5 | Literary | interior, subtext, precise diction |
| claude-sonnet-4.5 | Commercial Excellent | scene craft, clear beats |
| gpt-4o | Clear & Direct | momentum, accessible |
| experimental | Experimental | bold voice, still coherent |

### Labels

- `Write • Auto` · `Write • Guided` · `Write • Tone Shift · Continue` · `Tone Shift • Restyle` (`tool: toneRestyle`)

### Apply

Insert only (write). Restyle: Replace allowlist. Keep & continue: Insert + Auto.

---

## Rewrite

| | |
|--|--|
| Domain | `runRewrite.ts` |
| Settings | `rewriteSettings` · default cardCount 3, lengthMode same, keepOriginalStyle true |

### System

```
You are a fiction rewriting assistant. Return only the rewritten prose.
Preserve character voice, continuity, and Story Bible facts while applying the rewrite task.
```

### Builtin presets

| id | label | instruction |
|----|-------|-------------|
| rephrase | Rephrase | Rephrase the passage while preserving meaning and voice. |
| shorter | Shorter | Make the passage shorter and tighter without losing key meaning. |
| longer | Longer | Expand the passage with richer detail while staying on point. |
| more-descriptive | More Descriptive | Add vivid description and concrete imagery. |
| show-not-tell | Show, not Tell | Convert telling into showing — dramatize through action, sensory detail, and dialogue instead of summarizing. |
| more-inner-conflict | More Inner Conflict | Heighten internal conflict, doubt, and contradictory desires. |
| more-intense | More Intense / Emotional | Intensify emotion and stakes without melodrama. |
| add-dialogue | Add Dialogue | Introduce or expand natural dialogue that advances the moment. |
| change-tone-pov | Change Tone / POV | Shift tone and/or point of view as appropriate for the scene. |
| sensory-focus | Sensory Focus | Rewrite with strong sensory focus (sight, smell, touch, sound, taste). |
| author-style | Author Style | Rewrite in a distinctive literary style (Hemingway-like, Gothic, or Romantic as fits the passage). |

### User shape

```
Task: {label}
{instruction}
{length line}
[Keep original style…]
[Tone adjustments: …]
[variant]
Output only the rewritten passage…
[truncation note]
Original:
"""…"""
```

### Runtime notes

- Prompt windowed; **full** text in `beforeSnippet` + full `sourceFrom`/`sourceTo` for Replace  
- maxTokens: same ×4 cap 1800; shorter ×2.5 cap 1200; longer ×5 cap 2400  
- temp 0.75  

---

## Describe / Expand / Brainstorm / Related Words

**Domain:** `runSpark.ts` + `selectionBudget.ts`  
**Settings:** `sparkSettings`

### sparkSystemPrompt

See `selectionBudget.ts` — describe / related-words / expand / brainstorm / sensory craft systems (output-only, Bible-aware).

### Describe presets

| id | label |
|----|-------|
| five-senses | 5 Senses + Metaphor |
| visual-only | Visual Only |
| emotional | Emotional / Inner State |
| sensory-action | Sensory + Action |
| related-words | Related Words / Synonyms |

Defaults: preset five-senses, intensity 0.7, all senses on, cards **3**.  
Selection required. Bible slim 700 (related-words 300).

### Expand presets

flesh-pacing · add-dialogue · slow-scene · sensory-detail · heighten-tension · next-beat  
Defaults: cards 3, expandLength 0.6, keepTone true. temp 0.75.

### Brainstorm categories

dialogue · characters · world-building · plot-points · names · places · objects · descriptions · article-ideas · tweets · something-else  

Defaults: cards **3** (1–6). temp 0.9 / surprise 1.05. maxTokens 280. Related Words is always **1** card.  
Context windowed ≤800 words. Not on Replace allowlist.

---

## Sensory / Shrink / Quick Edit / Feedback

**Domain:** `runStoryTools.ts`

| Tool | System | User essence | temp | maxTokens | Replace? |
|------|--------|--------------|------|-----------|----------|
| Sensory | sensory craft | Stronger sensory detail; output only rewrite | 0.75 | rewrite-class | yes |
| Shrink Ray | default | Numbered story beats | 0.4 | 500 | no |
| Quick Edit | default | Apply instruction exactly; output only edited | 0.55 | rewrite-class | yes |
| Feedback | default | 5-point critique | 0.5 | 700 | no |

---

## Continuity Coach

**Domain:** `runContinuityCoach.ts`, `buildContinuityPrompt.ts`

Full system requires sections: Contradictions · Continuity flags · Open questions · Author asks.  
Passage last ~1100 words. Slim Bible 700. temp 0.35. No Replace. Track promises → Promise Tracker.

---

## Plugins

**System:** `You are a fiction writing assistant. Be concrete and useful.`  
**Template:** `{{selection}}` + `{{bible}}` (slim 700); `useBible: false` on runGeneration.

| Name | Intent |
|------|--------|
| Simulate Beta Reader | likes / confusions / suggestion |
| Talk to Character | first-person character |
| Novel to Screenplay | sluglines / dialogue |
| Find Plot Holes | continuity / motivation |
| Poem in Character Voice | short poem |
| Simulate Reader Reaction | emotional beats |
| Raise the Stakes | 5 concrete ways |
| Chapter Summary | 5–8 sentence synopsis |
| Inner Monologue | POV interiority |
| World Detail Pass | setting consistent with Bible |
| Dialogue Polish | subtext / rhythm |
| Title Ideas | 12 titles |

---

## History apply

**Replace allowlist:** rewrite, expand, describe, sensory, quickEdit, toneRestyle  

**wordDiff:** complete only; n×m > 50_000 → coarse fallback  

**Not Replace:** write, brainstorm, feedback, continuity, shrink, plugin, draft, visualize, canvas, analyze  

---

*See root HOW-IT-WORKS.md for shell, AI routing, Bible, Analyze, Draft, Canvas, World Map, Chat, STT, backend.*
