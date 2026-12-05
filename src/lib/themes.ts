/**
 * DreamCatcher theme tokens — 8 pastel + 5 dark (Modules 7 & 9).
 */
export type ThemeId =
  | "blossom"
  | "mint-breeze"
  | "peach-cream"
  | "sky-lilac"
  | "butter-rose"
  | "seafoam"
  | "lavender-fog"
  | "apricot-dawn"
  | "midnight-ink"
  | "charcoal-plum"
  | "forest-night"
  | "ocean-deep"
  | "espresso";

export type ThemeDef = {
  id: ThemeId;
  label: string;
  group: "pastel" | "dark";
  swatch: string;
};

export const THEMES: ThemeDef[] = [
  { id: "blossom", label: "Blossom", group: "pastel", swatch: "#f9c5e4" },
  { id: "mint-breeze", label: "Mint Breeze", group: "pastel", swatch: "#bfe8c4" },
  { id: "peach-cream", label: "Peach Cream", group: "pastel", swatch: "#ffc9b8" },
  { id: "sky-lilac", label: "Sky Lilac", group: "pastel", swatch: "#b7d8fb" },
  { id: "butter-rose", label: "Butter Rose", group: "pastel", swatch: "#f5e6a8" },
  { id: "seafoam", label: "Seafoam", group: "pastel", swatch: "#9fdde8" },
  { id: "lavender-fog", label: "Lavender Fog", group: "pastel", swatch: "#cfc5e6" },
  { id: "apricot-dawn", label: "Apricot Dawn", group: "pastel", swatch: "#f3b86b" },
  { id: "midnight-ink", label: "Midnight Ink", group: "dark", swatch: "#1a1b2e" },
  { id: "charcoal-plum", label: "Charcoal Plum", group: "dark", swatch: "#2a2438" },
  { id: "forest-night", label: "Forest Night", group: "dark", swatch: "#1c2a22" },
  { id: "ocean-deep", label: "Ocean Deep", group: "dark", swatch: "#15202b" },
  { id: "espresso", label: "Espresso", group: "dark", swatch: "#2c2118" },
];

export function applyThemeToDocument(themeId: ThemeId): void {
  document.documentElement.setAttribute("data-theme", themeId);
}
