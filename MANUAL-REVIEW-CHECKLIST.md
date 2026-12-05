# MANUAL REVIEW CHECKLIST

**What this is:** The human / desktop smoke list for DreamCatcher after Waves A–C.  
**When you come back:** Do this list with a real build + Ollama (or cloud key). Automated tests already passed; these are the things only you can confirm in the UI.

**Related (deeper detail):** `docs/plans/deep-review/SMOKE-CHECKLIST.md`  
**How it works docs:** `HOW-IT-WORKS.md` · `docs/plans/deep-review/MASTER-REPORT.md`

---

## 0. Before you start

### Launch

```bash
cd /home/davis/Documents/DreamCatcher
./AppImage/DreamCatcher_0.1.0_amd64.AppImage
```

If the AppImage is old (before Waves A–C), rebuild first:

```bash
npm run tauri:build
cp -f src-tauri/target/release/bundle/appimage/DreamCatcher_0.1.0_amd64.AppImage AppImage/
chmod +x AppImage/DreamCatcher_0.1.0_amd64.AppImage
```

### Prep

- [ ] Ollama running **or** cloud API key set (Settings → AI)
- [ ] Open or create a project with a few chapters of prose
- [ ] Story Bible has at least 1–2 characters and optional style sample
- [ ] Optional: Hybrid mode if you want to test provider chips / fallback

### Mark results

| Mark | Meaning |
|------|---------|
| ☐ | Not done |
| ✅ | Pass |
| ❌ | Fail (note what broke) |
| — | Skipped on purpose |

---

## 1. Trust (Wave A) — do these first

These protect the manuscript. Failures here are highest priority.

| Done | # | What to do | What “pass” looks like |
|------|---|------------|-------------------------|
| ☐ | **A1** | Select a **long** passage (>~1200 words) → **Rewrite** → run | History card shows **Partial**; toast about only first ~N words; **Replace updates that window only** (unsent tail intact) |
| ☐ | **A2** | Select a **short** sentence → Rewrite → **Replace** | Only that span is replaced; rest of document intact |
| ☐ | **A3** | After a Rewrite completes, **edit** the original sentence → click **Replace** | App refuses or warns (“source changed” / similar) — does not clobber wrong text |
| ☐ | **A4** | Place cursor **mid-chapter** → **Write Auto** → Insert | Continuation matches scene **before cursor**, not only the end of the document |
| ☐ | **A5** | Chat: Bible on, ask about a character, then a **second** turn about them | Turn 2 still knows Bible cast (not “forgot” after first reply) |
| ☐ | **A6** | Chat: start a long reply → **Cancel** | Stream stops; busy state clears; UI usable again |
| ☐ | **A7** | Draft → **Generate Scenes** → use History **Apply scenes** / Append | Scenes land in Draft panel; raw JSON is **not** dumped into the manuscript as the only path |
| ☐ | **A8** | Status badge with Hybrid + Ollama down + key present (if you can) | Shows **Hybrid · Cloud ready** (not “fallback” as the healthy label) |
| ☐ | **A9** | History card after any AI tool | Provider chip present when generation ran (`ollama` / cloud / `via …` if fallback) |

---

## 2. Honesty & thrift (Wave B)

| Done | # | What to do | What “pass” looks like |
|------|---|------------|-------------------------|
| ☐ | **B1** | Write with Bible on → open History **Looked at** chiclets | Chips roughly match what makes sense for slim/long lookback (not random full cast if gated) |
| ☐ | **B2** | Select a **single word** → **Related Words** | **One** History card; **no Replace** button |
| ☐ | **B3** | Brainstorm idea → **Add to Bible** | Confirm dialog appears before applying |
| ☐ | **B4** | Write settings: uncheck **Use Story Bible** | Master Bible for other tools still works when Bible toggle is on |
| ☐ | **B5** | Settings → AI → Hybrid map | Rows exist for sensory, quickEdit, toneRestyle, plugin, shrink, bible-suggest |
| ☐ | **B6** | Chat **Allow edits** → model returns actions → Review | Checklist / confirm; bubble does **not** show raw ` ```json ` fences as the main text |
| ☐ | **B7** | Large project Analyze (or many chapters) | Amber warning / toast about long run if corpus is large |
| ☐ | **B8** | Export project that has dialogue like “Authorization denied” | Export **succeeds** (may warn); not hard-blocked forever |
| ☐ | **B9** | Rewrite panel with a selection open | Shows **On: … · N words** (frozen source) |
| ☐ | **B10** | Complete rewrite with changes → purple diff | Deleted words show as **strike-through**, not invisible |

---

## 3. Craft, Draft, portability (Wave C)

| Done | # | What to do | What “pass” looks like |
|------|---|------------|-------------------------|
| ☐ | **C1** | **Feedback** on a long chapter | Structured critique; feels like it saw more than only the opening |
| ☐ | **C2** | **Shrink Ray** on a long chapter | Beats feel end-aware, not only first pages |
| ☐ | **C3** | Continuity Coach → **Track promises** | Mostly open questions / author asks; not random every `?` in the book |
| ☐ | **C4** | Draft: pick **outline chapter 2** → Generate Scenes → sticky after reopen panel | Chapter choice sticks; Generate uses that chapter |
| ☐ | **C5** | Full Chapter with “create document” on; outline row had no linked doc | New doc created; outline can link when documentId was empty |
| ☐ | **C6** | Draft **Generate** tab | Preflight chips: Bible / scenes / ~words / continuity |
| ☐ | **C7** | **Describe** (any preset) → History | **No Replace** — Insert/Copy only |
| ☐ | **C8** | Empty doc **3 Openings** Write chip (if shown) | Runs 3 cards; does **not** permanently force settings card count to 3 for later Writes |
| ☐ | **C9** | Settings → Voice with Whisper not downloaded | Says needs download / not “offline ready” until model present |
| ☐ | **C10** | World Map: set apply mode **history-only** for this project | Mode sticks for that project |
| ☐ | **C11** | Export a project `.zip` with draft scenes + map filled → import elsewhere/new | Draft / map / series membership stub survive if exported |
| ☐ | **C12** | Import a manuscript file | Recycling Bin is **not** full of default “Untitled” junk from import |

---

## 4. Core happy paths (always)

| Done | # | What to do | What “pass” looks like |
|------|---|------------|-------------------------|
| ☐ | **R1** | New prose → Write Auto → **Insert** | Manuscript changes only when you Insert |
| ☐ | **R2** | Select sentence → Rewrite → **Preview** → clear → Replace | Preview clears cleanly; Replace applies intended text |
| ☐ | **R3** | Local mode, Ollama **stopped** | Tools grey / amber CTA; no fake “success” generations |
| ☐ | **R4** | Bible field Suggest → Accept | Fills or appends the field as designed |
| ☐ | **R5** | Analyze → Review → Apply **subset** only | Only selected proposals apply |

---

## 5. When something fails

1. Note the **#** (e.g. A1), what you clicked, and what happened.
2. Check `docs/plans/deep-review/MASTER-REPORT.md` for the related P0/P1/P2 id.
3. Optional: re-run automated gate:

```bash
cd /home/davis/Documents/DreamCatcher
npx tsc --noEmit
npm test -- --run
```

4. If the package feels out of date, rebuild AppImage (commands at top).

---

## 6. Your sign-off (fill when done)

| Area | Result | Date | Notes |
|------|--------|------|-------|
| Wave A trust (§1) | ☐ pass / ☐ fail | | |
| Wave B honesty (§2) | ☐ pass / ☐ fail | | |
| Wave C craft/portability (§3) | ☐ pass / ☐ fail | | |
| Core paths (§4) | ☐ pass / ☐ fail | | |
| **Overall ready for daily writing** | ☐ yes / ☐ no | | |

**Minimum bar for “safe enough to write daily”:**  
A1–A4, A5–A6, R1–R3 all pass.  
**Strong bar:** all of §1–§4 pass.

---

## 7. UI: configure cards then click-to-run (interaction polish)

After the UI layout fix (keep instant presets):

| Done | # | What to check | Pass looks like |
|------|---|---------------|-----------------|
| ☐ | **U1** | Open **Describe** / **Expand** | **Cards 1–5** appear **above** the style list; helper text “Set cards… then click a style” |
| ☐ | **U2** | Open **Brainstorm** | Cards control is **above** the category grid |
| ☐ | **U3** | Open **Rewrite** | Single Cards 1–5 strip at top; no second “Generate N cards” checkbox in Advanced |
| ☐ | **U4** | Start a multi-card Rewrite, while pending | Card count + tones + length are **locked**; presets grey |
| ☐ | **U5** | Write menu (chevron) | **Cards** at top of menu before Auto / Guided / Tone |
| ☐ | **U6** | Tone Shift → Restyle with **no** selection | Restyle button **disabled** |

---

## 8. Already done for you (don’t re-do unless code changed)

As of the last agent session (Waves A–C implemented):

- Automated: `tsc` clean, full unit suite, production frontend build
- Trust fixes: partial rewrite safety, range integrity, before-cursor Write lookback, Chat Bible every turn + Cancel, provider chips, scenes re-apply, etc.
- Honesty/thrift: chiclets = inject set, hybrid map rows, export soft-warn, etc.
- Craft/portability: Draft sticky chapter, Feedback/Shrink windows, project zip draft/map/series fields, etc.

You only need this **manual** list for UI confidence.
