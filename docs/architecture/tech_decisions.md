# Tech Decisions

## Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Desktop shell | Tauri 2 | Native window/menus/dialogs, small binary, fast startup on Linux Mint |
| UI | React 19 + TypeScript | Matches module specs; rich ecosystem for editor/canvas |
| Styling | Tailwind + shadcn/ui | Rapid familiar controls (dropdowns, tabs, cards, switches) |
| Editor | Tiptap (ProseMirror) | Fiction prose, selection ranges, floating menus, insert/replace |
| Client state | Zustand | Simple stores for Bible toggle, tool settings, layout |
| DB | SQLite (via Tauri/Rust) | Offline projects, history, canvas; no server |
| Secrets | Tauri stronghold / OS keyring via plugin | API keys never in plain DB |
| Local LLM | Ollama HTTP API | Spec default; easy model management |
| Cloud | xAI Grok first; OpenAI-compatible clients for others | Module 10 |
| Canvas | `@xyflow/react` (React Flow) | Drag cards, connections, outline generation |
| DnD lists | `@dnd-kit` | Scenes, document tree reorder |
| Build | Vite + Tauri bundler | `.deb` + AppImage |

## Rejected alternatives

| Option | Why not |
|--------|---------|
| Electron | Larger, slower; worse “small native app” story |
| Pure GTK/Qt | Cannot deliver all module UI/features efficiently |
| Monaco as primary editor | Wrong UX for manuscripts / selection rewrite |
| LM Studio primary | Keep as future OpenAI-compat endpoint only |
| localStorage as source of truth | Weak for large projects / export integrity |

## API shapes (locked)

```ts
// ai/types.ts
export type AiProviderMode = "local" | "cloud" | "hybrid";
export type AiProviderId = "ollama" | "grok" | "openai" | "anthropic" | "gemini" | "custom";

export type CallAiInput = {
  tool: string;           // "write" | "rewrite" | "visualize" | ...
  prompt: string;
  system?: string;
  options?: {
    temperature?: number;
    maxTokens?: number;
    forceProvider?: AiProviderId;
    stream?: boolean;
    signal?: AbortSignal;
  };
};

export type CallAiResult =
  | { kind: "text"; text: string }
  | { kind: "image"; urlOrPath: string; mime?: string };
```

```ts
// domain/prompt
formatBibleForPrompt(bible, { excludeIds?: string[] }): string
```

## UI theming

- CSS variables for 8 pastel + 5 dark themes (Module 9).
- Pastel gradient header inspired by reference images (pink/lavender/cream) — product look, not Mint system theme takeover.
- Serif for project titles / brand; sans for UI chrome.

## Versioning

- App semver starting `0.1.0`.
- SQLite migrations numbered; never edit applied migrations.
