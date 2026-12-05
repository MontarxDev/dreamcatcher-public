/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/ai/canUseAi", () => ({
  useCanUseAi: () => false,
  aiOfflineHint: () => "Install or start Ollama in Settings → AI.",
}));

import { FillBibleFromStoryButton } from "@/components/bible/FillBibleFromStoryButton";

describe("FillBibleFromStoryButton", () => {
  it("is visible and clickable even when no AI is ready, with an honest hint", () => {
    render(<FillBibleFromStoryButton />);
    const btn = screen.getByTestId("bible-fill-from-story");
    expect(btn).toBeTruthy();
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    expect(btn.getAttribute("data-tooltip")).toMatch(/Settings → AI/);
  });
});
