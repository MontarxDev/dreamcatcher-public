/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CharactersTab } from "@/components/bible/CharactersTab";
import { newEmptyCharacter, type StoryBibleData } from "@/domain/bible/types";

function bible(name = "Tina Marlow"): StoryBibleData {
  return {
    overview: { braindump: "", genre: "", subgenre: "", styleSample: "" },
    characters: [newEmptyCharacter({ name, role: "Protagonist" })],
    customCharacterRoles: [],
    world: { locations: [], magicRules: "", timeline: "" },
    factions: [],
    plot: { synopsis: "", beats: [], scenes: [], outlineChapters: [] },
    keyDetails: "",
    items: [],
    lore: [],
    styleProfile: null,
    trash: [],
  };
}

describe("Character actions menu", () => {
  afterEach(() => cleanup());

  it("portals the menu and keyboard moves, activates, and Escape returns to the trigger", () => {
    const onChange = vi.fn();
    render(<CharactersTab characters={bible().characters} all={bible()} onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "Character actions" });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Character actions" });
    expect(menu.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(menu.parentElement?.parentElement).toBe(document.body);
    expect(trigger.contains(menu)).toBe(false);
    const protect = screen.getByRole("menuitem", { name: /protect/i });
    expect(document.activeElement).toBe(protect);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    const bin = screen.getByRole("menuitem", { name: /move to bin/i });
    expect(document.activeElement).toBe(bin);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(protect);
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onChange).toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("menu", { name: "Character actions" }), { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Character actions" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
