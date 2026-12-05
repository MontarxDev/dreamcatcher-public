import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";

export function toggleTypewriter(): void {
  const s = useSettingsStore.getState();
  const next = !s.typewriterMode;
  s.setTypewriterMode(next);
  toast(next ? "Typewriter scrolling on: your line stays in the middle." : "Typewriter scrolling off.", "info", { ttlMs: 2500 });
}
