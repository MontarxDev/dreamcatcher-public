/**
 * The one copy for "About DreamCatcher". The command-palette About dialog and
 * Settings > About both render <AboutPanel/>, which reads only from here, so
 * the two can never drift apart.
 */
export const DEDICATION_LINE_1 = "Dedicated to my father, David Davis.";
export const DEDICATION_LINE_2 = "The man of a thousand stories and endless dreams.";

export const ABOUT_TITLE = "DreamCatcher";
export const ABOUT_TAGLINE =
  "Personal local writing assistant. Offline-first via Ollama, optional cloud.";
export const ABOUT_MADE_FOR = "Made for local writers";
export const HELP_TIP =
  "Tip: highlight text in the editor (or right-click it) to open selection tools — Rewrite, Expand, and more.";

export function aboutVersionLine(version: string): string {
  return `Version ${version} · ${ABOUT_MADE_FOR}`;
}

export const ABOUT_LICENSE =
  "All rights reserved. Copyright (c) 2026 MontarxDev. See the license file shipped with this app.";

export const ABOUT_CREDITS = "A local writing app. These parts are made by other people:";

export const THIRD_PARTY_LICENSES: readonly { name: string; license: string }[] = [
  { name: "Tauri", license: "Apache-2.0 OR MIT" },
  { name: "React", license: "MIT" },
  { name: "TipTap and ProseMirror", license: "MIT" },
  { name: "Transformers.js (Whisper)", license: "Apache-2.0" },
  { name: "Literata and Source Sans 3", license: "SIL Open Font License" },
];
