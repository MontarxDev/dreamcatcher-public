import { act, fireEvent, screen } from "@testing-library/react";

/**
 * History card footer actions are either the inline primary button or an item
 * in the card's overflow menu. Tests care about the action, not where it sits,
 * so this finds it inline first and otherwise opens the menu (once).
 */
export function cardAction(name: RegExp | string): HTMLElement {
  const inline = screen.queryAllByRole("button", { name });
  if (inline.length > 0) return inline[0];
  const existing = screen.queryAllByRole("menuitem", { name, hidden: true });
  if (existing.length > 0) return existing[0];
  const checks = screen.queryAllByRole("menuitemcheckbox", { name, hidden: true });
  if (checks.length > 0) return checks[0];
  const more = screen.getByTestId("history-card-more");
  act(() => {
    fireEvent.click(more);
  });
  const items = [
    ...screen.queryAllByRole("menuitem", { name, hidden: true }),
    ...screen.queryAllByRole("menuitemcheckbox", { name, hidden: true }),
  ];
  if (items.length === 0) {
    throw new Error(`No card action matching ${String(name)} (inline or in menu)`);
  }
  return items[0];
}

/** True when the action exists inline or in the menu (opens the menu to look). */
export function hasCardAction(name: RegExp | string): boolean {
  try {
    cardAction(name);
    return true;
  } catch {
    return false;
  }
}

/** Click a card action wherever it lives (finds it before entering act). */
export function clickCardAction(name: RegExp | string): void {
  const el = cardAction(name);
  act(() => {
    fireEvent.click(el);
  });
}
