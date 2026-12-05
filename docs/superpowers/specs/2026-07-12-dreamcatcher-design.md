# DreamCatcher Design Spec

**Date:** 2026-07-12  
**Status:** Approved (brainstorm walkthrough)  
**Product:** Personal local AI writing app — native desktop app for Linux Mint (cross-platform)

## Locked decisions

| Decision | Choice |
|----------|--------|
| Architecture | Layered desktop app (UI → domain → AI router → persistence) |
| Shell | Tauri 2 + React 19 + TypeScript + Tailwind + shadcn/ui |
| Editor | Tiptap / ProseMirror |
| Local AI | Ollama (primary) |
| Cloud AI | Grok (xAI) first-class; also OpenAI, Anthropic, Gemini, custom OpenAI-compatible |
| Branding | DreamCatcher with placeholder logo/splash (replace later) |
| Plugins | Curated starter set (~8–15) + Create New Plugin |
| Spec source | Exactly the 10 modules in `references/Detailed documents/` + UI screenshots in `the project reference images` |

## Goals

- Feel like an installed desktop program: real window, menu bar, native dialogs, installer, small size, fast startup — not a site opened in Chrome/Firefox.
- Offline-first via Ollama; optional cloud including Grok for text and Visualize images.
- Provide a familiar writing-app layout: tools, Story Bible context, History cards, and a selection menu, as described in the 10 modules.

## Non-goals (v1)

- Fake “1000+” marketplace plugins (use curated set).
- Marketing widgets (Live Classes / Community / YouTube) — replace with local-useful widgets.
- Pixel-perfect match of every early mockup if it conflicts with native desktop behavior; prioritize module specs + provided reference images.

## Architecture overview

```
UI (React modules)
  → Domain services (projects, bible, history, plugins, canvas)
    → AI router callAI() → Ollama | Grok | other providers | Imagine
    → Persistence → SQLite + secure key storage + .zip export
```

### UI shell

- **Homepage:** placeholder DreamCatcher logo, + New, Import, project cards; widgets: Plugins, Deleted Projects, Local model status.
- **Editor:** resizable three columns — left document tree (~240px) | Tiptap center | right History/Chat (~320px).
- **Top tools:** Write, Rewrite, Describe, Brainstorm, Visualize, First Draft, Canvas, More Tools.
- **Status:** `100% Local • Ollama connected` or `Grok Mode` badge.
- **Native:** Tauri menu bar (File / Edit / View / AI / Help); Ctrl+K palette; Ctrl+B Bible; F11 focus mode.

### Domain

- Story Bible JSON per project; master toggle; Key Details; chiclets on outputs; per-card chiclet exclusion.
- History cards for every tool result (Insert / Replace / Copy / thumbs / pin / delete).
- Chat with Bible + last ~300 editor words.
- Canvas board state; plugin registry (built-in + user).

### AI router

- Modes: Local | Cloud | Hybrid.
- Hybrid: local for speed/simple; Grok for complex + Visualize when key/network OK; auto-fallback offline.
- Per-tool “Force Grok” override.
- Streaming + cancel; errors as retryable History cards or clear CTAs.

### Persistence

- SQLite under `~/.local/share/DreamCatcher/`.
- API keys in Tauri secure storage only.
- Export/import `.zip` (project + Bible + history + canvas + plugins).

## Module coverage

| Module | Scope |
|--------|--------|
| 1 | Shell, homepage, three-column layout, navigation |
| 2 | Story Bible + context injection |
| 3 | Write (Auto / Guided / Tone Shift) |
| 4 | Rewrite + floating selection trigger |
| 5 | Describe, Expand, Brainstorm + selection menu |
| 6 | Draft/Scenes, Canvas, Plugins entry |
| 7 | Right sidebar History/Chat + settings entry |
| 8 | Plugins deep dive, additional tools, selection menu |
| 9 | Global settings, export/import, polish, assembly |
| 10 | Cloud providers, Grok, Visualize images |

## Supporting documents

- [ARCHITECTURE.md](../../architecture/ARCHITECTURE.md)
- [folder_structure.md](../../architecture/folder_structure.md)
- [tech_decisions.md](../../architecture/tech_decisions.md)
- [module_implementation_map.md](../../architecture/module_implementation_map.md)
- [cloud_grok_integration.md](../../architecture/cloud_grok_integration.md)
- [linux_mint_specifics.md](../../architecture/linux_mint_specifics.md)
- [testing_plan.md](../../architecture/testing_plan.md)
- [TRACKER.md](../../TRACKER.md)
- [Implementation plan](../plans/2026-07-12-dreamcatcher-implementation.md)

## Success criteria

1. App installs/runs on Linux Mint as a desktop binary with menu bar and native dialogs.
2. Full offline path works with Ollama (no API key).
3. Grok key enables cloud text + Visualize images; Hybrid falls back cleanly.
4. End-to-end: New project → Bible → Write → Rewrite → Describe → Draft → Export.
5. Selection menu + History cards + Bible chiclets behave as specified in modules 2–8.
