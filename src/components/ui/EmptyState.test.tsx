/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/components/ui/EmptyState";

afterEach(() => {
  cleanup();
});

describe("EmptyState", () => {
  it("renders title and body", () => {
    render(
      <EmptyState title="No items yet" body="Create one to get started." />,
    );
    expect(screen.getByText("No items yet")).toBeTruthy();
    expect(screen.getByText("Create one to get started.")).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("omits icon wrapper when icon is not provided", () => {
    const { container } = render(<EmptyState title="Empty" />);
    expect(container.querySelector("[aria-hidden]")).toBeNull();
  });

  it("renders optional icon", () => {
    render(
      <EmptyState
        title="Empty"
        icon={<span data-testid="empty-icon">★</span>}
      />,
    );
    expect(screen.getByTestId("empty-icon")).toBeTruthy();
  });

  it("does not render CTA when actionLabel is omitted", () => {
    render(<EmptyState title="Empty" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders CTA and fires onAction", () => {
    const onAction = vi.fn();
    render(
      <EmptyState title="Empty" actionLabel="Add item" onAction={onAction} />,
    );
    const btn = screen.getByRole("button", { name: "Add item" });
    fireEvent.click(btn);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("respects actionDisabled on default CTA", () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="Empty"
        actionLabel="Add"
        onAction={onAction}
        actionDisabled
      />,
    );
    const btn = screen.getByRole("button", { name: "Add" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("prefers custom action slot over actionLabel", () => {
    render(
      <EmptyState
        title="Empty"
        actionLabel="Default"
        action={<button type="button">Custom</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Custom" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Default" })).toBeNull();
  });

  it("accepts size=sm without throwing", () => {
    expect(() =>
      render(<EmptyState title="Compact" size="sm" />),
    ).not.toThrow();
  });
});
