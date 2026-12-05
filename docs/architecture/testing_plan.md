# Testing Plan

## Levels

1. **Unit** — PromptBuilder, provider resolution (Local/Cloud/Hybrid), Bible chiclet exclusion.  
2. **Component** — Selection menu option sets (word vs sentence+), History card actions (mocked AI).  
3. **Integration** — SQLite round-trip; export/import `.zip` without keys.  
4. **Manual E2E** — Full writer flows on Linux Mint with real Ollama; optional Grok key.

## Automated (as scaffolding lands)

| Area | Tooling |
|------|---------|
| Domain pure functions | Vitest |
| React components | Vitest + Testing Library |
| Rust DB migrations | `cargo test` |

AI network calls are mocked in unit/component tests. Manual only for live Ollama/Grok.

## Module checklists (manual)

### Module 1 — Shell
- [ ] Homepage ↔ editor switch  
- [ ] Tool dropdown shells open  
- [ ] Story Bible toggle highlights  
- [ ] Columns resize; focus mode hides sidebars  

### Module 2 — Bible
- [ ] Off → no chiclets  
- [ ] Add character → appears in Write context  
- [ ] Remove chiclet → excluded for that card only  
- [ ] Export/import Bible JSON  

### Module 3 — Write
- [ ] Auto uses last 400–600 words + Bible  
- [ ] Tone Shift changes output character  
- [ ] Card count / length / creativity respected  
- [ ] Works offline with Ollama  

### Module 4 — Rewrite
- [ ] Highlight → floating Rewrite  
- [ ] Show not Tell preset  
- [ ] Replace swaps editor text  
- [ ] Custom preset persists  

### Module 5 — Spark tools
- [ ] Single word vs long selection menus differ  
- [ ] Describe insert works  
- [ ] Brainstorm Add to Bible  
- [ ] Escape dismisses menu  

### Module 6 — Draft / Canvas / Plugins
- [ ] Scenes → Generate Full Chapter  
- [ ] Canvas outline generation  
- [ ] Custom plugin runs and can pin to toolbar  

### Module 7 — History / Chat / Settings
- [ ] Write creates History card  
- [ ] Chat uses Bible  
- [ ] Theme change applies globally  

### Module 8 — Plugins / extras
- [ ] Plugin create/use  
- [ ] Visualize CTA without key  
- [ ] Extra tools land in History  

### Module 9 — Polish / export
- [ ] Full flow New → Bible → Write → Rewrite → Describe → Draft → Export  
- [ ] 50k-word project remains usable  
- [ ] Toasts / shortcuts / offline badge  

### Module 10 — Cloud
- [ ] Grok Test Connection  
- [ ] Visualize returns image card with key  
- [ ] Cloud off → Ollama only  
- [ ] Hybrid uses Grok for images/complex  

## Release gate

All Module 9 full-flow items + Linux Mint install smoke test in `linux_mint_specifics.md` must pass before calling v0.1 “usable”.
