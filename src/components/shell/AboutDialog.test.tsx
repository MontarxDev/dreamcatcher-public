/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AboutDialog } from "./AboutDialog";
import { useShellStore } from "@/stores/shellStore";
import { APP_VERSION } from "@/lib/appVersion";

describe("AboutDialog", () => {
  beforeEach(() => useShellStore.getState().setAboutOpen(true));
  afterEach(() => cleanup());

  it("shows the real app version", () => {
    render(<AboutDialog />);
    expect(screen.getByText(new RegExp(`Version ${APP_VERSION.replace(/\./g, "\\.")}`))).toBeTruthy();
    expect(screen.queryByText(/Version 0\.1\b/)).toBeNull();
  });
});
