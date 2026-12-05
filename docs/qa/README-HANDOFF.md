# DreamCatcher QA → Grok Build handoff

**Date:** 2026-09-23  
**Build tested:** Vite `npm run dev` at http://127.0.0.1:5173/ (browser/localStorage; no API keys; Ollama offline)  
**Repo:** MontarxDev/DreamCatcher  

## Give Grok Build this file

`docs/qa/GROK-BUILD-ISSUES.md`  
(also mirrored at `/workspace/DreamCatcher-QA/GROK-BUILD-ISSUES.md`)

## What we did

Product QA only (no code edits): Design Critic + UI Walker + Flow Tester + deep click-through.

## Headline defects

1. **Analyze this chapter crashes** (React hooks) — white screen  
2. **Series create/join is a dead click** (Bible + homepage)  
3. **UX:** empty-page marketing chips, brochure homepage, redundant Story Bible entry, AI-first Bible footer, Account-first Settings  

## What works (offline UI pass)

Create/rename project & chapters, Story Bible manual character, World Map place, Canvas cards, History/Chat empty states, Settings tabs, Export .zip, Import picker open, Recycling Bin chrome, Ctrl+K palette (except Analyze crash path), Find & Replace preview.

## After Grok Build

Ask Code Monkey to re-run the retest checklist at the bottom of `GROK-BUILD-ISSUES.md`.


## Also give Grok Build

`docs/qa/DEAD-CONTROLS.md` — every dead/silent/crash control to wire or hide.
