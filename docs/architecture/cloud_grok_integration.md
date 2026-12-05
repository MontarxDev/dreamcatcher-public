# Cloud & Grok Integration

## Modes

| Mode | Text | Images (Visualize) |
|------|------|--------------------|
| Local | Ollama only | Disabled → CTA “Connect Grok for images” |
| Cloud | Selected cloud provider | Grok Imagine when provider is Grok (or configured image provider) |
| Hybrid | Ollama default; Grok for complex tools + images | Grok when online + key present |

Complex tools (Hybrid → prefer Grok when available): Draft full chapter, Feedback, Find Plot Holes, user-forced “Force Grok”.

## Settings UI (Module 9/10)

Settings → **AI & Models**:

1. Segmented control: Local | Cloud | Hybrid  
2. Enable Cloud Models switch  
3. Provider: Grok (xAI) | OpenAI | Anthropic | Gemini | Custom OpenAI-compatible  
4. Grok fields: API key (masked), Test Connection, model (`grok-4-heavy`, `grok-4`, `grok-beta`), “Use Grok for all text + images”, temperature, max tokens, default for new projects  
5. Ollama base URL (default `http://127.0.0.1:11434`), auto-detect models  
6. Clear all keys  

## Endpoints

- Chat: `https://api.x.ai/v1/chat/completions` (OpenAI-compatible messages)  
- Images: Grok Imagine API as documented by xAI at implementation time — isolate in `ai/imagine.ts` so URL/payload can change without touching UI  
- Never log API keys; redact Authorization headers in debug logs  

## `callAI` routing (pseudocode)

```ts
async function callAI(input: CallAiInput): Promise<CallAiResult> {
  const s = getSettings();
  const provider = resolveProvider(s, input); // forceProvider > mode rules > tool rules

  if (input.tool === "visualize") {
    if (!canUseGrokImages(s)) throw new VisualizeNeedsGrokError();
    return imagineWithGrok(input, s);
  }

  if (provider === "ollama") return ollamaChat(input, s);
  if (provider === "grok") return grokChat(input, s);
  return openaiCompatChat(provider, input, s);
}
```

## Visualize UX

1. Highlight text → Visualize (toolbar or selection menu).  
2. Options: Generate scene image | Character portrait | Cover art.  
3. Prompt = selection + Bible context summary.  
4. History card shows image + Insert into document (markdown/image node) + Regenerate + Download.  
5. No key → card/CTA opens Settings AI tab.

## Security

- Keys in Tauri secure storage only.  
- Export `.zip` must **exclude** API keys.  
- Warning copy: “Never store keys in plain text.”  

## Offline behavior

- Detect failed cloud fetch / no network → if Hybrid, retry Ollama for text; for Visualize show offline message.  
- Toolbar badge: Local vs Grok Mode.
