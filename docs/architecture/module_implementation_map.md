# Module Implementation Map

Maps each reference module to code areas and phase in [TRACKER.md](../TRACKER.md).

| Module | Spec file | Primary code | Phase | Depends on |
|--------|-----------|--------------|-------|------------|
| 1 Interface & Navigation | Module 1 | `components/shell`, `homepage`, `layout` | P1–P2 | Scaffold |
| 2 Story Bible | Module 2 | `components/bible`, `domain/bible`, `domain/prompt` | P4 | Projects DB |
| 3 Write | Module 3 | `components/tools/Write*`, `stores/writeSettings` | P6 | AI router, Bible, History |
| 4 Rewrite | Module 4 | `components/tools/Rewrite*`, `selection` | P7 | Editor selection, History |
| 5 Describe/Expand/Brainstorm + Selection | Module 5 | `components/tools/{Describe,Expand,Brainstorm}*`, `selection` | P8 | Selection menu, History |
| 6 Draft/Scenes/Canvas/Plugins | Module 6 | `components/tools/Draft*`, `canvas`, `plugins` | P10 | Bible, AI, Documents |
| 7 Right sidebar / Chat / Settings entry | Module 7 | `sidebar-right`, `settings` (partial) | P5, P9 | History service |
| 8 Plugins deep dive & extra tools | Module 8 | `plugins`, Feedback/Visualize/ShrinkRay/QuickEdit | P10–P11 | Plugins registry |
| 9 Settings / Export / Polish / Assembly | Module 9 | `settings`, `domain` export, packaging | P12 | All features |
| 10 Cloud + Grok + Visualize images | Module 10 | `ai/*`, Visualize tool, settings AI tab | P11 | AI router, secrets |

## Feature → acceptance (quick)

| Feature | Done when |
|---------|-----------|
| Homepage | + New, project cards, open editor |
| Three-column shell | Resize, collapse, F11 focus |
| Document tree | New/rename/delete/drag, Story Bible toggle |
| Tiptap editor | Format toolbar, placeholder, quick action chips |
| Selection menu | Word vs sentence+ options; Escape dismiss |
| Story Bible | Tabs CRUD; context in prompts; chiclets |
| Write | Auto/Guided/Tone Shift; N cards; settings respected |
| Rewrite | Presets + custom; replace/insert |
| Describe/Expand/Brainstorm | Presets; Add to Bible on brainstorm |
| History/Chat | Cards actions; project-aware chat |
| Draft/Canvas | Scenes → chapter; canvas → outline |
| Plugins | Curated set + create/pin |
| Settings | Themes, AI providers, shortcuts list |
| Export | `.zip` round-trip |
| Grok/Visualize | Test connection; image card with download/regenerate |
| Packaging | `.deb` and/or AppImage runs on Mint |

## Reference images to match while building

Use files in the project reference images especially:

- Main Page when you first start the app.png
- Fresh Story.png / Fresh story2.png
- Write Options.png / Rewrite Options…
- BrainStorm options.png / Describe Settings.png
- Collapsed and Hidden side panels and story bible.png
- Canvas secltion.png / Create Scene for the story.png
- Story Bible Under the main writing section.png
- opening page settings.png / Options per project.png
