import { useEffect } from "react";
import { useSettingsStore } from "@/stores/settingsStore";

/** Apply persisted theme / typography on app boot. */
export function ThemeBootstrap() {
  const applyDocumentCss = useSettingsStore((s) => s.applyDocumentCss);
  const applyAiRuntime = useSettingsStore((s) => s.applyAiRuntime);

  useEffect(() => {
    applyDocumentCss();
    applyAiRuntime();
  }, [applyDocumentCss, applyAiRuntime]);

  return null;
}
