# AI routing & providers — deep dive

Companion to root [`HOW-IT-WORKS.md`](../../HOW-IT-WORKS.md).

---

## Readiness

**Files:** `src/ai/connectionStatus.ts`, `canUseAi.ts`

| Mode | Ready when |
|------|------------|
| local | Ollama connected |
| cloud | API key for selected provider |
| hybrid | Ollama **or** key |

`AI_OFFLINE_HINT`: *Start Ollama or add a cloud API key (Cloud/Hybrid) in Settings → AI*

Status pills: Local Mode · Ollama connected · Hybrid · cloud fallback · Ollama offline · Grok/OpenAI/… connected, etc.

---

## callAI flow

**File:** `src/ai/router.ts`

1. `getAiSettings()` + readiness stores  
2. `resolveProvider(settings, input, runtime)`  
3. If `tool === "visualize"` → image path (Grok/OpenAI only)  
4. Else Ollama or cloud chat  
5. Hybrid: on eligible error, fallback to the other side  

**Excluded from fallback:** `VisualizeNeedsGrokError`, `AbortError`  

**Missing cloud key in hybrid:** `runCloudChat` may immediately use Ollama instead of throwing.

---

## resolveProvider

**File:** `src/ai/resolveProvider.ts`

Order:

1. `options.forceProvider` (tests; rarely used in prod)  
2. mode `local` → ollama  
3. mode `cloud` → `cloudProviderId`  
4. mode `hybrid`:  
   - tool mapped **cloud** → cloud provider  
   - tool mapped **local** + Ollama down + key present → **cloud** (pre-call)  
   - else ollama  

`cloudProvider === "ollama"` remaps to **grok** for cloud id.

---

## Hybrid tool map

**File:** `src/ai/types.ts`

```
HYBRID_ROUTABLE_TOOLS:
  write, rewrite, chat, brainstorm, describe, expand,
  draft, feedback, visualize, analyze, continuity

DEFAULT_HYBRID_TOOL_SOURCE:
  write/rewrite/chat/brainstorm/describe/expand/analyze/continuity → local
  draft/feedback → local
  visualize → cloud
```

Unknown tool ids (plugin, worldmap, canvas, sensory, quickEdit…) → **local**.

---

## Adapters

| Provider | File | Protocol |
|----------|------|----------|
| Ollama | `ollama.ts` | `/api/chat` NDJSON |
| Grok chat | `grok.ts` → openaiCompat | `https://api.x.ai/v1` |
| OpenAI / custom | `openaiCompat.ts` | chat/completions SSE |
| Anthropic | `anthropic.ts` | Messages API; system top-level |
| Gemini | `gemini.ts` | generateContent + systemInstruction |
| Grok images | `imagine.ts` | images/generations |
| OpenAI images | `openaiImages.ts` | dall-e / gpt-image |

Streaming default: on unless `stream: false`.  
Temperature / maxTokens: mostly pass-through; Anthropic defaults max_tokens 4096 if omitted.

---

## Settings defaults

| Field | Default |
|-------|---------|
| aiMode | local |
| ollamaBaseUrl | http://127.0.0.1:11434 |
| ollamaModel | llama3.1 |
| cloudProvider | grok |
| grokModel | grok-3-mini |
| grokImageModel | grok-imagine-image-quality |
| openaiModel | gpt-4o-mini |
| openaiImageModel | dall-e-3 |
| anthropicModel | claude-haiku-4-5-20251001 |
| geminiModel | gemini-2.0-flash |
| defaultTemperature | 0.7 |
| defaultMaxTokens | 800 |

Keys live only in `secrets.json` (0600), never in settings persist.

`applyAiRuntime()` pushes into router on every AI setter + rehydrate + ThemeBootstrap.

---

## Prose Mode vs real backend

| Layer | Role |
|-------|------|
| Prose Mode labels | Craft strings in Write/Draft **user** prompts |
| `describeProseModeBackend` | Honest “Will run: Local · …” / “Cloud · …” using **resolveProvider** |
| `proseModeAutoModel` | Optionally pick preferred **installed Ollama** tag |
| Cloud model fields | **Never** switched by Prose Mode |

Preferred Ollama tags (`proseModeModels.ts`): e.g. Literary prefers llama3.1:8b / gemma2:9b / …

---

## Ollama install catalog (bands)

| Band | Examples |
|------|----------|
| speed | llama3.2:1b, llama3.2:3b, phi3:mini |
| balanced | mistral:7b, llama3.1:8b |
| quality | gemma2:9b, qwen2.5:14b, llama3.1:70b |

Hardware probe recommends by VRAM/RAM + disk margin.

---

## Visualize image path

1. Provider ollama → error (needs cloud)  
2. grok + key → `imagineWithGrok`  
3. openai + key → `imagineWithOpenAI`  
4. other cloud → error  

Prompt prefixes by `visualizeKind` (scene / portrait / cover), sliced ~4000 chars.

---

## Tool temp / token examples

| Area | Temp | maxTokens |
|------|------|-----------|
| Write | creativity map | words×2.2 |
| Chat / plugins | defaults 0.7 / 800 | |
| Feedback | 0.5 | 700 |
| Shrink | 0.4 | 500 |
| Analyze Pass A | 0.2 | 900–1400 |
| Continuity | 0.35 | ≤1200 |
| Bible suggest | 0.4 | 500 |
| World Map | ~0.45–0.5 | scaled |

---

## End-to-end

```
UI tool
  → domain runner
    → runGeneration / callAI
      → resolveProvider
      → ollamaChat | runCloudChat | imagine*
      → hybrid fallbacks
  ← text | image
  → History / Chat / Analyze proposal
```
