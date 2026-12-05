# Folder Structure

Target layout after scaffolding (Tauri 2 + Vite + React + TypeScript).

```text
DreamCatcher/
├── references/                    # Spec source (do not modify for app logic)
│   ├── Detailed documents/        # 10 module .docx specs
├── docs/
│   ├── TRACKER.md                 # Checkbox progress for /goal
│   ├── GOAL.md                    # How to run phases with /goal
│   ├── architecture/              # Supporting architecture docs
│   └── superpowers/
│       ├── specs/                 # Design spec
│       └── plans/                 # Implementation plan
├── src-tauri/                     # Rust backend
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs
│   │   ├── commands/              # IPC: db, secrets, fs, health
│   │   ├── db/                    # SQLite schema + migrations
│   │   └── paths.rs               # ~/.local/share/DreamCatcher
│   ├── icons/                     # Placeholder app icons
│   ├── Cargo.toml
│   └── tauri.conf.json
├── src/                           # React frontend
│   ├── main.tsx
│   ├── App.tsx
│   ├── styles/
│   │   └── themes.css             # Pastel + dark CSS variables
│   ├── components/
│   │   ├── shell/                 # Title area, menu-driven chrome, status bar
│   │   ├── homepage/
│   │   ├── layout/                # ThreeColumn, Resizers, FocusMode
│   │   ├── editor/                # Tiptap editor, format toolbar, quick actions
│   │   ├── selection/             # Floating selection menu
│   │   ├── sidebar-left/          # Tree, Story Bible toggle
│   │   ├── sidebar-right/         # History cards, Chat
│   │   ├── bible/                 # Full Bible modal tabs
│   │   ├── tools/                 # Write, Rewrite, Describe, Expand, Brainstorm,
│   │   │                          # Draft, Visualize, Feedback, etc.
│   │   ├── canvas/
│   │   ├── plugins/
│   │   └── settings/
│   ├── domain/
│   │   ├── projects/
│   │   ├── bible/
│   │   ├── history/
│   │   ├── plugins/
│   │   ├── canvas/
│   │   └── prompt/                # formatBibleForPrompt, tool prompt builders
│   ├── ai/
│   │   ├── router.ts              # callAI
│   │   ├── types.ts
│   │   ├── ollama.ts
│   │   ├── grok.ts
│   │   ├── openaiCompat.ts
│   │   └── imagine.ts             # Visualize / Grok images
│   ├── stores/                    # Zustand
│   ├── lib/                       # hooks, cn(), shortcuts
│   └── assets/                    # Placeholder logo
├── plugins-builtin/               # JSON prompt templates for curated plugins
├── package.json
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── README.md
```

## Responsibility rules

- `components/tools/*` — UI only; no direct `fetch` to Ollama/Grok.
- `domain/*` — business rules; calls `ai/router` and Tauri commands.
- `ai/*` — provider adapters only.
- `src-tauri/*` — persistence, secrets, OS integration.

## Data on disk (runtime, not in repo)

```text
~/.local/share/DreamCatcher/
├── dreamcatcher.db
├── exports/
└── thumbnails/
```
