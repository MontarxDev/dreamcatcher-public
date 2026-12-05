/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

function openCustom() {
  useSettingsStore.setState({
    open: true,
    tab: "ai",
    aiMode: "cloud",
    cloudProvider: "custom",
  });
  render(<SettingsModal />);
  return screen.getByRole("textbox", { name: "Trusted custom hosts" }) as HTMLTextAreaElement;
}

describe("Settings: Trusted custom hosts (SEC-001)", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      customBaseUrl: "",
      customBaseUrlAllowlist: [],
      customBaseUrlAllowlistDropped: [],
    });
  });
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({
      open: false,
      tab: "appearance",
      aiMode: "local",
      cloudProvider: "grok",
      customBaseUrl: "",
      customBaseUrlAllowlist: [],
      customBaseUrlAllowlistDropped: [],
    });
  });

  it("lets you start a new line while typing (draft is not re-scrubbed per keystroke)", () => {
    const ta = openCustom();
    fireEvent.focus(ta);
    fireEvent.change(ta, { target: { value: "ok.example.com\n" } });
    expect(ta.value).toBe("ok.example.com\n");
    fireEvent.change(ta, { target: { value: "ok.example.com\napi.example.net" } });
    expect(ta.value).toBe("ok.example.com\napi.example.net");
    // Saved on blur (so a half-typed line never wipes a matching Base URL).
    expect(useSettingsStore.getState().customBaseUrlAllowlist).toEqual([]);
    fireEvent.blur(ta);
    expect(useSettingsStore.getState().customBaseUrlAllowlist).toEqual([
      "ok.example.com",
      "api.example.net",
    ]);
  });

  it("shows an inline note naming each dropped entry and why (live, then after save)", () => {
    const ta = openCustom();
    fireEvent.focus(ta);
    fireEvent.change(ta, {
      target: { value: "ok.example.com\n169.254.169.254\nevil.local" },
    });
    expect(screen.getByTestId("trusted-hosts-dropped-note").textContent).toMatch(
      /Won't be saved/,
    );
    fireEvent.blur(ta);
    expect(useSettingsStore.getState().customBaseUrlAllowlist).toEqual(["ok.example.com"]);
    const note = screen.getByTestId("trusted-hosts-dropped-note");
    expect(note.textContent).toMatch(/Not saved/);
    expect(note.textContent).toMatch(/169\.254\.169\.254/);
    expect(note.textContent).toMatch(/IP address/);
    expect(note.textContent).toMatch(/evil\.local/);
    expect(note.textContent).toMatch(/\.local/);
  });

  it("on blur the box shows exactly what was saved; the note stays to explain the rest", () => {
    const ta = openCustom();
    fireEvent.focus(ta);
    fireEvent.change(ta, { target: { value: "ok.example.com\n10.0.0.5" } });
    fireEvent.blur(ta);
    expect(ta.value).toBe("ok.example.com");
    expect(screen.getByTestId("trusted-hosts-dropped-note").textContent).toMatch(/10\.0\.0\.5/);
  });

  it("no note when every entry is kept", () => {
    const ta = openCustom();
    fireEvent.focus(ta);
    fireEvent.change(ta, { target: { value: "llm.mycompany.com" } });
    expect(screen.queryByTestId("trusted-hosts-dropped-note")).toBeNull();
  });

  it("shows entries dropped while loading older saved settings", () => {
    useSettingsStore.setState({
      customBaseUrlAllowlist: ["ok.example.com"],
      customBaseUrlAllowlistDropped: [
        { entry: "169.254.169.254", reason: "IP addresses aren't allowed; use a hostname" },
      ],
    });
    const ta = openCustom();
    expect(ta.value).toBe("ok.example.com");
    expect(screen.getByTestId("trusted-hosts-dropped-note").textContent).toMatch(
      /169\.254\.169\.254/,
    );
  });

  it("saves the draft if Settings closes while the box still has focus (Esc)", () => {
    const ta = openCustom();
    fireEvent.focus(ta);
    fireEvent.change(ta, { target: { value: "llm.mycompany.com\n10.1.2.3" } });
    cleanup();
    expect(useSettingsStore.getState().customBaseUrlAllowlist).toEqual(["llm.mycompany.com"]);
    expect(useSettingsStore.getState().customBaseUrlAllowlistDropped.map((d) => d.entry)).toEqual([
      "10.1.2.3",
    ]);
  });

  it("reflects outside store changes while not focused", () => {
    const ta = openCustom();
    act(() => useSettingsStore.getState().setCustomBaseUrlAllowlist(["a.example.com"]));
    expect(ta.value).toBe("a.example.com");
  });

  it("help text states the real rule", () => {
    openCustom();
    const help = screen.getByTestId("trusted-hosts-help").textContent ?? "";
    expect(help).toMatch(/Exact hostnames only, one per line/);
    expect(help).toMatch(/built-in list/);
    expect(help).toMatch(/localhost/);
    expect(help).toMatch(/127\.0\.0\.1/);
    expect(help).toMatch(/IP addresses/);
    expect(help).toMatch(/\.local/);
    expect(help).toMatch(/dropped/);
    // No longer claims IPs are merely "blocked" while silently storing them.
    expect(help).not.toMatch(/are blocked\.$/);
  });
});
