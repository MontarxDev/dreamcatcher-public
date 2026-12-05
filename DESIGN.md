---
name: DreamCatcher
description: A novelist's desk in morning light, with paper panels and a warm tray of tools.
colors:
  wisteria: "#a78bfa"
  pressed-wisteria: "#5b21b6"
  indigo-night: "#1e1b4b"
  plum-ink: "#3b2f4a"
  plum-muted: "rgba(59, 47, 74, 0.72)"
  plum-line: "rgba(59, 47, 74, 0.12)"
  hover-fill: "color-mix(in oklab, #3b2f4a 8%, transparent)"
  page: "#ffffff"
  vellum: "rgba(255, 255, 255, 0.92)"
  warm-tray: "#f8e7dc"
  morning-pink: "#f9c5d1"
  morning-lilac: "#e2d1f9"
  morning-butter: "#fde68a"
  blush-room: "oklch(0.985 0.01 350)"
  success-ink: "#064e3b"
  success-wash: "#ecfdf5"
  success-line: "#a7f3d0"
  success-dot: "#10b981"
  warn-ink: "#78350f"
  warn-wash: "#fffbeb"
  warn-line: "#fde68a"
  warn-dot: "#f59e0b"
  danger-ink: "#7f1d1d"
  danger-wash: "#fef2f2"
  danger-line: "#fecaca"
  rewrite-wash: "color-mix(in oklab, #c4b5fd 48%, transparent)"
typography:
  display:
    fontFamily: "Literata Variable, Iowan Old Style, Palatino Linotype, Palatino, Book Antiqua, Georgia, serif"
    fontSize: "1.85rem"
    fontWeight: 400
    lineHeight: 1.75
  headline:
    fontFamily: "Literata Variable, Iowan Old Style, Palatino Linotype, Palatino, Book Antiqua, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 400
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Literata Variable, Iowan Old Style, Palatino Linotype, Palatino, Book Antiqua, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 400
  body:
    fontFamily: "Source Sans 3 Variable, Segoe UI, Helvetica Neue, Arial, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 400
    lineHeight: 1.75
  label:
    fontFamily: "Source Sans 3 Variable, Segoe UI, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.25
rounded:
  pill: "9999px"
  card: "16px"
  menu: "12px"
  control: "8px"
  base: "10px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.wisteria}"
    textColor: "{colors.indigo-night}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.wisteria}"
    textColor: "{colors.indigo-night}"
  button-secondary:
    backgroundColor: "{colors.warm-tray}"
    textColor: "{colors.plum-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.blush-room}"
    textColor: "{colors.plum-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "36px"
  button-pill:
    backgroundColor: "{colors.page}"
    textColor: "{colors.plum-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  button-pill-hover:
    backgroundColor: "color-mix(in oklab, #ffffff 88%, #3b2f4a)"
    textColor: "{colors.plum-ink}"
  button-pill-open:
    backgroundColor: "{colors.page}"
    textColor: "{colors.pressed-wisteria}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  icon-button:
    textColor: "{colors.plum-muted}"
    rounded: "{rounded.pill}"
    size: "32px"
  icon-button-hover:
    backgroundColor: "{colors.hover-fill}"
    textColor: "{colors.plum-ink}"
  field:
    backgroundColor: "{colors.vellum}"
    textColor: "{colors.plum-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.menu}"
    padding: "8px 12px"
  card:
    backgroundColor: "{colors.page}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.card}"
    padding: "16px"
  mode-chip:
    backgroundColor: "color-mix(in oklab, #ffffff 72%, transparent)"
    textColor: "{colors.plum-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
---

# Design System: DreamCatcher

## Overview

**Creative North Star: "The Writing Desk"**

Morning light on a desk. The wash behind the app is daylight: pink, lilac, and butter. Panels are paper. Tools sit in a warm tray. The chapter is the work; the chrome stays close and quiet.

DreamCatcher is a wide desktop window for one novelist. Density belongs in the tool tray and the side panels. The manuscript stays a measured page. Motion is short, 150ms when a control changes and 180ms when a menu arrives, and it only marks a change of state.

Blossom is the default theme, and the values in this file are Blossom. Twelve other themes replace the same roles. Five of them are dark and retint the status washes so they stay readable. A new screen does not invent a palette.

**Key Characteristics:**

- Morning wash behind solid paper panels
- Plum Ink for reading, Wisteria only for action, focus, and selection
- Serif for the story, sans for the tools
- Pills in a warm tray, hairline borders, small ink shadows
- Flat pages; lift only on tools, cards, and menus

## Colors

Blossom is morning light on paper. The accent is rare. Ink does the reading.

### Primary

- **Wisteria** (`#a78bfa`): The primary button, the open-tool mark, keyboard focus, and text selection.
- **Pressed Wisteria** (`#5b21b6`): Text and suggestion marks that must sit on paper: accent labels, and the purple of a proposed rewrite.
- **Indigo Night** (`#1e1b4b`): Text on a Wisteria fill.

### Neutral

- **Plum Ink** (`#3b2f4a`): Titles, manuscript text, and icons. Not pure black.
- **Plum Muted** (`rgba(59, 47, 74, 0.72)`): Secondary chrome copy.
- **Plum Line** (`rgba(59, 47, 74, 0.12)`): Hairline borders and dividers.
- **Hover Fill** (`color-mix(in oklab, #3b2f4a 8%, transparent)`): The ink wash on icon buttons and quiet rows.
- **Page** (`#ffffff`): Cards, tool pills, and the manuscript sheet.
- **Vellum** (`rgba(255, 255, 255, 0.92)`): Translucent panels over the wash, and fields.
- **Warm Tray** (`#f8e7dc`): The toolbar behind the pills.
- **Morning Pink** (`#f9c5d1`), **Morning Lilac** (`#e2d1f9`), **Morning Butter** (`#fde68a`): The three stops of the desk wash, drawn at 135 degrees.
- **Blush Room** (`oklch(0.985 0.01 350)`): The flat fallback behind the wash.

### Status

These colors mean state. They are not a second brand.

- **Success** wash `#ecfdf5`, ink `#064e3b`, line `#a7f3d0`, dot `#10b981`.
- **Warn** wash `#fffbeb`, ink `#78350f`, line `#fde68a`, dot `#f59e0b`.
- **Danger** wash `#fef2f2`, ink `#7f1d1d`, line `#fecaca`.
- **Rewrite wash** (`color-mix(in oklab, #c4b5fd 48%, transparent)`): The paper behind proposed words. The words themselves are Pressed Wisteria.

**The One Accent Rule.** Wisteria marks the primary action, the open tool, keyboard focus, and text selection. It is not a fill for idle chrome.

**The Morning Wash Rule.** One gradient field sits behind the desk. Panels on top are solid paper. A second gradient, or a frosted blur, does not belong on a panel.

## Typography

**Display Font:** Literata (bundled, variable, OFL; fallback Iowan Old Style, Palatino Linotype, Palatino, Book Antiqua, Georgia)
**Body Font:** Source Sans 3 (bundled, variable, OFL; fallback Segoe UI, Helvetica Neue, Arial)

Both faces ship inside the app (`src/assets/fonts`, Latin + Latin-ext) so Linux, macOS and Windows render the same and no font CDN is ever contacted. The old system names stay in the stack only as a fallback.

**Character:** The serif is the book. The sans is the desk around it. Neither face is a display costume, and neither is tracked tight except the wordmark.

### Hierarchy

- **Display** (400, 1.85rem, line-height 1.75): The first heading inside the manuscript.
- **Headline** (400, 1.5rem, tracking -0.025em): The DreamCatcher wordmark.
- **Title** (400, 1.125rem): The open project, a series name, and manuscript subheads. Manuscript h2 is 1.45rem and h3 is 1.2rem, still in the serif.
- **Body** (400, 1.05rem, line-height 1.75): The chapter, held to 72 characters.
- **Label** (500, 0.875rem, line-height 1.25): Tool pills and control text. Status and the mode chip step down to 0.75rem.

**The Two Voices Rule.** Serif carries the book: the wordmark, the project title, section titles, and manuscript headings. Sans carries controls, status, and the chapter body.

## Layout

The editor is a desk, not a stack of cards. From top to bottom: a wordmark bar, a tool tray, three columns, and a status footer. The manuscript is the center column. Document and history sidebars can collapse to a tab. Home is a library: a header, then paper cards in a column about 64rem wide, with a side stack of notes.

The header becomes two rows below 720px: the wordmark and icon buttons, then New and Import. The editor itself is not refitted into a phone shell.

Space follows 4, 8, 12, 16, and 24px. Related tools sit 8px apart. A panel's padding is 12 or 16px. Sections on the home library separate by 24px.

Layers, from the page up: chrome 20, menus 60, overlays 80, toasts 100, modals 120, confirms 200.

## Elevation & Depth

Depth is hybrid. The page is flat. Tools, cards, and menus carry a small shadow tinted with Plum Ink, so the lift belongs to the desk rather than to a gray drop. Dialogs are the exception: they sit on a black scrim at 68% opacity. A toolbar menu does not.

### Shadow Vocabulary

- **Tool rest** (`0 1px 2px color-mix(in oklab, var(--dc-ink) 12%, transparent)`): Pills and cards at rest.
- **Menu lift** (`0 12px 32px color-mix(in oklab, var(--dc-ink) 14%, transparent)`): Open menus, and a library card under the pointer.

**The Flat Page Rule.** The manuscript and the side panels stay flat. A shadow means the thing can be picked up: a tool, a card, or a menu. A menu does not dim the chapter.

## Shapes

Pills for anything you press in the tray. Gentle corners for paper. The shared radius is 10px; rectangular buttons sit just inside that, at 8px. Menus and fields use 12px. Library cards use 16px. Icon buttons are circles, 32px across.

Borders are the hairline Plum Line, including the edge of a card against the wash. Empty states use that line dashed.

**The Pill Tray Rule.** Every tool in the tray is a full pill. Do not drop a square button into that row.

## Components

Controls are refined and restrained. One family, one accent, no extra chrome.

### Buttons

- **Shape:** Rectangular actions use an 8px corner. Tray tools are pills.
- **Primary:** Wisteria fill, Indigo Night text, 36px tall, 8px by 16px of padding. Hover lowers opacity to 90%. Disabled drops to 50% opacity.
- **Secondary:** Warm Tray fill and Plum Ink text, same size.
- **Outline:** Blush Room fill, a hairline, Plum Ink text. Hover uses the theme accent surface.
- **Hover / Focus:** Every control shows a 2px Wisteria outline, 2px outside the shape, when reached by keyboard. The primary button also fades on hover.

**The Restrained Control Rule.** Hover darkens a pill with a little Plum Ink, or washes an icon with Hover Fill. It does not introduce a new hue. The open tool is Pressed Wisteria text plus a 1.5px Wisteria line drawn inside the pill.

### Control, type and icon tokens

Defined in `src/styles/themes.css`, enforced by `src/designTokens.test.ts`.

| Token | Value | Use |
| --- | --- | --- |
| `--dc-control-min` | 24px | Hard floor for any interactive target (WCAG 2.5.8) |
| `--dc-control-sm` | 28px | `.dc-icon-btn-sm`: compact icon buttons in dense panels |
| `--dc-control-md` | 32px | `.dc-icon-btn`: default icon buttons |
| `--dc-radius-sm` / `-md` / `-lg` | 8 / 12 / 16px | The corner scale: buttons and tiles / menus, fields, cards / dialogs. Pills stay `9999px`. The tutorial's ad-hoc 0.45-0.85rem radii were snapped to these |
| `--dc-text-xs` / `-sm` / `-base` | 12 / 14 / 16px | The only type sizes for UI text (no `text-[9-11px]`) |
| `--dc-icon-stroke` | 1.75 | Applied to every `svg.lucide` in CSS |
| `--dc-switch-w` / `-h` | 44 x 24px | `.dc-switch` for every on/off switch |

Do not hand-size icon buttons with `p-1`-style padding; use `.dc-icon-btn-sm`.

### Chips

- **Style:** Status chips are full pills on the success or warn wash, with that state's ink and a 1px ring in that state's line. A 6px dot sits at the left.
- **State:** Connected uses success. Not ready uses warn. The mode chip in the tray is quieter: Plum Muted text, a hairline, no status color, because it names the mode rather than proving a connection.

### Cards / Containers

- **Corner Style:** 16px on library cards, 12px on menus.
- **Background:** Page for cards. Vellum when a panel must sit on the wash.
- **Shadow Strategy:** Tool rest at rest. Menu lift when the card is under the pointer or the panel is a menu.
- **Border:** A hairline of Plum Line.
- **Internal Padding:** 16px on a library card. 12px inside a menu.

### Inputs / Fields

- **Style:** 12px corner, Vellum fill, hairline, 8px by 12px of padding. Placeholder is Plum Ink at 45%.
- **Focus:** The same 2px Wisteria outline as every other control. The caret is Pressed Wisteria.
- **Error / Disabled:** Error copy uses Danger ink. Disabled controls fall to about 45% opacity and do not take the hover wash.

### Navigation

The top bar carries the project name in the serif, save state, and icon buttons for back, export, help, and settings. The tray is the tool row. Sidebars are lists, not a second toolbar: the selected document is a Page chip with the tool-rest shadow, and a row hover is Hover Fill. Tabs in the history panel use a 2px Wisteria underline on the active name.

Below 720px the home header wraps. The editor keeps its columns and collapses a sidebar to an edge tab instead of becoming a phone app.

## Do's and Don'ts

### Do:

- **Do** paint surfaces from the role tokens, including selection, the caret, and scrollbars.
- **Do** keep keyboard focus as a 2px Wisteria outline, 2px outside the control.
- **Do** use success, warn, and danger only for those states.
- **Do** recolor by swapping the same roles. Blossom is the default, not the only legal theme.

### Don't:

- **Don't** set reading text in pure black or a neutral gray. The ink is Plum Ink, or that ink mixed down.
- **Don't** dim the chapter behind a toolbar menu. The scrim is for dialogs.
- **Don't** blur a panel, and don't stack a second gradient on top of the morning wash.
- **Don't** set a section title in small capitals. The heading is the name, in the serif.
- **Don't** turn this system into a marketing hero or a phone-first shell.
