# DreamCatcher raw QA walk

Date: 2026-09-23
Environment: `http://127.0.0.1:5173/`, Vite preview, localStorage, no API keys, Ollama offline.

## Summary

The core local writing flow is usable: a project opened, project rename persisted, chapters could be added/renamed/reordered/deleted, Story Bible sections opened, manual Story Bible edits worked, formatting controls were present, Canvas and World Map supported manual cards/places, Find & Replace previewed matches, Recycling Bin exposed restore/delete actions, and Settings/About/Shortcuts rendered. AI-dependent actions were consistently unavailable with an explicit Ollama setup path.

Two high-impact defects were found: the Analyze-this-chapter action crashes the app, and the Series create/join control is a dead click. Other findings concern confusing Help routing, trash item naming, and continuity command feedback.

## Issues

### 1. Analyze this chapter crashes the application

- title: Analyze this chapter causes a React hook crash
- severity: major
- where: Editor > More Tools > AI Review > Analyze this chapter
- steps to reproduce:
  1. Open any project and chapter.
  2. Open **More Tools**.
  3. Choose **Analyze this chapter**.
- expected vs actual: Expected a disabled/offline explanation or an analysis panel. Actual: the app crashed with `Rendered fewer hooks than expected` and required a reload/reopen to continue.
- Fix: one-line hint for Grok Build: Keep hook order unconditional and gate the analysis result UI inside stable conditional rendering; show an offline error state instead of crashing.

### 2. Series create/join control is a dead click

- title: Create / join series does nothing
- severity: major
- where: Story Bible > Series
- steps to reproduce:
  1. Open Story Bible.
  2. Select **Series**.
  3. Click **Create / join series**.
- expected vs actual: Expected a series creation/join dialog or navigation. Actual: no modal, toast, state change, or navigation appeared.
- Fix: one-line hint for Grok Build: Wire the control to a modal/form and surface success or validation feedback.

### 3. Help opens Settings > Shortcuts rather than a Help surface

- title: Help label routes to settings shortcuts
- severity: minor
- where: Global header > Help
- steps to reproduce:
  1. From the editor, click **Help**.
- expected vs actual: Expected contextual help, documentation, or a clearly titled help dialog. Actual: a Settings modal opened on the **Shortcuts** tab; it is useful but the route/label is surprising.
- Fix: one-line hint for Grok Build: Either rename the control to “Shortcuts” or open a Help hub with Shortcuts as one section.

### 4. Deleted document is listed as “Untitled” in Recycling Bin

- title: Recycle-bin item loses the deleted chapter title
- severity: minor
- where: More Tools/Command palette > Recycling Bin
- steps to reproduce:
  1. Delete a chapter/document.
  2. Open **Recycling Bin**.
- expected vs actual: Expected the deleted item to retain its document title for safe restore. Actual: the bin showed an item named **Untitled** with type DOCUMENT, making identification ambiguous.
- Fix: one-line hint for Grok Build: Preserve the source document title in the soft-delete record and display it in the bin.

### 5. Continuity Coach command gives no visible coach surface

- title: Continuity Coach selection only produces a generic setup toast
- severity: minor
- where: Command palette > Continuity Coach
- steps to reproduce:
  1. Press Ctrl+K.
  2. Choose **Continuity Coach** while Ollama is offline.
- expected vs actual: Expected a continuity panel or an explicit disabled state in the palette. Actual: the palette closed and a transient “Install or start Ollama in Settings → AI…” toast appeared, with no continuity-specific panel or explanation.
- Fix: one-line hint for Grok Build: Mark AI-only commands disabled when offline or open a named Continuity Coach panel with its offline state.

### 6. Desktop workspace feels sparse in the default editor state

- title: Large unused editor area and narrow utility sidebar reduce desktop information density
- severity: nit
- where: Main editor workspace
- steps to reproduce: Open a project with a short chapter and observe the default three-column layout.
- expected vs actual: Expected a desktop novelist workspace to use available width for document navigation/context. Actual: short content leaves a very large blank center and the right utility/chat panel is narrow; it can feel like a stretched phone layout at desktop width.
- Fix: one-line hint for Grok Build: Offer adjustable panel widths and a denser desktop layout when content is short.

## Coverage notes

### 1. Homepage

- Clicked New, Import Novel, Search, Help, Settings, and homepage project cards.
- New opened project creation; Import opened the file picker; Search and cards were reachable; Help/Settings were reachable.
- No additional homepage blocker found.

### 2. Project and documents

- Created/opened a project, renamed it to `QA Novel`, added Chapter 1 and Chapter 2, renamed documents, reordered where available, deleted a document, and verified the deleted document in Recycling Bin.
- No issue found in create/open/rename/add/reorder controls beyond the trash-title issue above.

### 3. Story Bible

- Opened Overview, Characters, World, Plot, Images, and Series.
- Added and edited a character manually without AI; tried manual world/plot entries and chapter/beat controls.
- Series create/join dead click is recorded above.
- No other Story Bible issue found.

### 4. Editor and writing tools

- Exercised Bold, Italic, Underline, Heading 1/2/3, alignment controls, Dictate, Write, Rewrite, Describe, Brainstorm, More Tools, and Story Tools categories (Writing, Editing, Brainstorm, Utility).
- With Ollama offline, AI actions were visibly disabled and pointed to Settings > AI; this is an acceptable offline state.
- Analyze this chapter crash is recorded above.

### 5. Right sidebar

- Opened History and Chat.
- History correctly showed an empty “No AI results yet” state.
- Chat showed a new chat, Allow edits and Full Story Bible controls, a clear offline explanation, disabled input/send, and New chat.
- No issue found in empty-state presentation.

### 6. Canvas, World Map, Recycling Bin, continuity

- Canvas: added Character, Beat, Theme, Note, and Image cards; edited a card body successfully; Generate Twist was disabled offline.
- World Map: added a place, edited its name/notes area, observed “Location added” toast, inspected connection-kind and journey controls, and verified empty-map state.
- Recycling Bin: opened category filters, restore/delete actions, and Empty bin; the deleted item title issue is recorded above. No destructive action was taken.
- Promise tracker: opened it and verified the empty “No open threads yet” advisory state.
- Continuity Coach: command behavior is recorded above.

### 7. Settings

- Visited Account, Appearance, AI & Models, Voice, Shortcuts, Data, and About.
- Account showed local display name; Appearance exposed pastel/dark themes, font size, spacing and paragraph options; AI showed Local/Cloud/Hybrid, Ollama setup, hardware probe and model recommendations; Voice showed Whisper/Vosk options and no-microphone status; Data showed export/import, series and Find & Replace tools; About showed version and system check; Shortcuts listed keyboard commands.
- No additional issue found.

### 8. Command palette

- Opened with Ctrl+K and inspected commands: Home, Focus mode, Story Bible, Settings, AI & Models, Data, Find & Replace, Export, Import, First Draft/Scenes, Canvas, World Map, Story Tools, Recycling Bin, Promise tracker, Write, Rewrite, Analyze Story, Continuity Coach, New project, and About.
- Tried Continuity Coach and Import. Import correctly opened the native file chooser; it was cancelled without selecting a file. Analyze crash is recorded above.

### 9. Find/Replace

- Opened from the command palette, searched `QA`, found one match in Chapter 1, and verified Replace selected remained a separate explicit action.
- No issue found; the preview-before-apply behavior was clear.

### 10. About / Help

- Opened About from the command palette and Settings > About; both rendered DreamCatcher/version information and a system-check action.
- Help opens Settings > Shortcuts; recorded as the confusing-label issue above.

## Passed / reassuring observations

- Offline AI affordances consistently explained how to install/start Ollama and did not accept secret/API-key data.
- Manual editing in Story Bible, Canvas, World Map, editor formatting, Find & Replace preview, and Recycling Bin navigation worked.
- Empty states for History, Chat, Canvas/World Map, Promise tracker, and Series were understandable except for the separate dead Series action.
- No code was edited and no API keys or credentials were entered.

## Coverage checklist

- [x] Homepage New / Import Novel / Search / Help / Settings / cards
- [x] Create/open project; rename; multiple documents; add/rename/delete/reorder
- [x] Story Bible Overview / Characters / World / Plot / Images / Series; manual add/edit
- [x] Editor formatting toolbar and visible writing tools
- [x] Right sidebar History / Chat and empty states
- [x] Canvas / World Map / Recycling Bin / Promise tracker / Continuity Coach
- [x] Settings Account / Appearance / AI & Models / Voice / Shortcuts / Data / About
- [x] Command palette and Analyze / Continuity / Import attempts
- [x] Find/Replace
- [x] About / Help
