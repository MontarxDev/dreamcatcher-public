# DC-002 — Shared chrome kit (home ↔ editor)

Date: 2026-09-24  
Status: Locked (Approach 1)  
Branch: `fix/dc-002-shared-chrome`

## Problem

Home and editor already share blush-shell + rounded surface, but header chrome still reads as two products: home uses a Wi‑Fi status pill + text “Shortcuts” / larger icons; editor uses icon-only Settings/Shortcuts and puts AI status only in the footer `StatusBadge`.

## Goals

1. One **AiStatusPill** component (same labels/colors as footer) used on home header and inside editor footer.
2. Shared **utility cluster** rhythm: Settings + Shortcuts via `dc-icon-btn` + size-4 icons (home drops text “Shortcuts”; tooltip remains).
3. Shared **header frame**: `border-b`, `px-4 py-2`, same muted ink tokens.
4. Home keeps text **Story Tools** (library-only).

## Non-goals

- Denser project grid / pulling home toward desk density
- Calming format or AI toolbars
- Moving the full footer StatusBadge onto home
- Changing library vs desk content roles

## Success

- Visual smoke: home and editor headers feel like one product family
- DC-002 marked FIXED in `docs/qa/GROK-BUILD-ISSUES.md` (and related retest notes if touched)
- PR against `main`; do not merge unless asked
