# DreamCatcher Overall Architecture

## Purpose

Native desktop creative-writing assistant that provides an AI-assisted fiction-writing workflow locally, with optional cloud (Grok-first). Spec source: the 10 reference modules + screenshots under `references/`.

## Layer diagram

```mermaid
flowchart TB
  subgraph presentation [Presentation]
    Pages[Homepage Editor Settings Bible Canvas]
    Components[Toolbars Sidebars Cards SelectionMenu]
  end
  subgraph application [Application Domain]
    ProjectService[ProjectService]
    BibleService[BibleService]
    HistoryService[HistoryService]
    PluginService[PluginService]
    CanvasService[CanvasService]
    PromptBuilder[PromptBuilder]
  end
  subgraph infrastructure [Infrastructure]
    AiRouter[AiRouter callAI]
    OllamaAdapter[OllamaAdapter]
    GrokAdapter[GrokAdapter]
    OpenAICompat[OpenAICompatAdapter]
    Db[SqliteRepository]
    Secrets[SecureStorage]
    Fs[ExportImport]
  end
  subgraph rust [Tauri Rust Core]
    Commands[IPC Commands]
    Menus[Native Menus Dialogs]
    Path[App Data Paths]
  end
  presentation --> application
  application --> infrastructure
  infrastructure --> rust
  AiRouter --> OllamaAdapter
  AiRouter --> GrokAdapter
  AiRouter --> OpenAICompat
```

## Runtime flow (AI tool click)

1. UI collects mode/preset + editor selection + write settings.
2. `PromptBuilder` merges Story Bible (if enabled), key details, tool instructions.
3. `HistoryService` creates a pending card.
4. `AiRouter.callAI` streams tokens into the card; user may cancel.
5. On complete: chiclets, Insert/Replace/Copy actions wired to Tiptap commands.
6. Persist card + document autosave via SQLite.

## State management

- **Zustand** stores for UI session state (open project, sidebar widths, active tool panels).
- **SQLite** is source of truth for durable data; stores hydrate on project open.
- Avoid duplicating Bible/history solely in memory without persistence.

## IPC boundary (Tauri)

Rust commands expose:

- `db_*` — CRUD for projects/documents/bible/history/canvas/plugins/settings
- `secrets_*` — set/get/clear provider API keys
- `fs_*` — export/import `.zip`, pick files
- `net_probe` — optional connectivity check for Hybrid
- `ollama_health` — ping configured Ollama base URL

Frontend never stores API keys in localStorage or SQLite.

## Extensibility

- New tools = new UI panel + prompt template + History label; always go through `callAI`.
- Plugins are prompt templates with metadata (icon, category, toolbar pin) — not arbitrary code execution in v1.

## Build outputs

- Dev: `tauri dev`
- Linux: `.deb` + AppImage
- Future: Windows MSI / macOS DMG from same project
