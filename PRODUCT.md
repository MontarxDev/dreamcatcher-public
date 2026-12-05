# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One novelist, alone at a desk on this computer. They are drafting and revising a long story: chapters, a Story Bible, a map, and a history of suggestions. The app is not a shared writing room and not a general notes tool.

## Product Purpose

DreamCatcher is the desk where that novel gets written. The novelist stays in the manuscript. Success is a draft they still control: suggestions they can accept, edit, ignore, or discard, including when the network and cloud models are absent.

## Positioning

Generations are proposals. The manuscript changes only when the novelist applies them. The same desk works offline, with a local model first and cloud models optional. A tool that writes straight into the chapter, or that requires an account before the first page, is a different product.

## Operating Context

A wide desktop window. Keyboard first, dense tools, one project open at a time. The novelist moves between the chapter, the Story Bible, the map, and History. There is no phone-first layout and no separate control style per operating system.

## Capabilities and Constraints

Confirmed in this interview:

- Solo use on one computer.
- Offline is the normal case. Cloud models are optional.
- The work surface is a long story: chapters, Story Bible, map, and history.
- The interface is the current React window inside the desktop app.

Already the product contract in `docs/plans/HOW-IT-SHOULD-WORK.md`:

- Intent, then propose, then review, then apply. AI does not silently rewrite the open chapter.
- History is where text and image suggestions arrive. Analyze fills the Bible, canvas, draft, and map only after review.
- World Map AI may update the board and can be undone. That exception is labeled.
- Story Tools are the built-in set. End users do not add their own prompt templates.
- API keys stay out of the manuscript, exports, and the local database.

Undecided: no accessibility standard beyond a usable desktop window was set.

## Brand Commitments

The name is DreamCatcher. No other voice, logo rule, or identity constraint was set in this interview.

## Evidence on Hand

- `docs/plans/HOW-IT-SHOULD-WORK.md` is the behavior contract.
- `HOW-IT-WORKS.md` is the map of what the app does today.

No customer quotes, reviews, press, or usage numbers are on file. Do not invent them.

## Product Principles

- One novelist, one computer, the chapter in front of them.
- Offline is complete. A cloud model is a choice, not a requirement.
- Suggestions wait. The manuscript changes only on an explicit apply.
- Design the wide desk: keyboard, dense tools, the story's own panels.
- Do not turn the window into a phone app or a marketing page.
