/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useSettingsStore } from "@/stores/settingsStore";

function openCustom() {
  useSettingsStore.setState({ open: true, tab: "ai", aiMode: "cloud", cloudProvider: "custom" });
  render(<SettingsModal />);
  return screen.getByRole("textbox", { name: "Base URL" }) as HTMLInputElement;
}

/** Simulate key-by-key typing (each change carries the whole value so far). */
function typeInto(el: HTMLInputElement, text: string) {
  let v = "";
  for (const ch of text) {
    v += ch;
    fireEvent.change(el, { target: { value: v } });
  }
}

describe("Settings: Custom Base URL field", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      customBaseUrl: "https://api.openai.com/v1",
      customBaseUrlAllowlist: ["llm.mycompany.com"],
      customBaseUrlAllowlistDropped: [],
      customBaseUrlRefused: null,
    });
  });
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({
      open: false,
      tab: "appearance",
      aiMode: "local",
      cloudProvider: "grok",
      customBaseUrl: "https://api.openai.com/v1",
      customBaseUrlAllowlist: [],
      customBaseUrlRefused: null,
    });
  });

  it("keeps every typed character (draft is not validated per keystroke)", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "" } });
    typeInto(input, "https://llm.mycompany.com/v1");
    expect(input.value).toBe("https://llm.mycompany.com/v1");
    // Nothing saved mid-typing, and the user is told so.
    expect(useSettingsStore.getState().customBaseUrl).toBe("https://api.openai.com/v1");
    expect(screen.getByTestId("base-url-note").textContent).toMatch(/Not saved yet/);
  });

  it("Enter validates and saves", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "https://llm.mycompany.com/v1" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useSettingsStore.getState().customBaseUrl).toBe("https://llm.mycompany.com/v1");
    expect(screen.queryByTestId("base-url-note")).toBeNull();
  });

  it("blur validates and saves a loopback proxy URL", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "http://127.0.0.1:1234/v1" } });
    fireEvent.blur(input);
    expect(useSettingsStore.getState().customBaseUrl).toBe("http://127.0.0.1:1234/v1");
    expect(input.value).toBe("http://127.0.0.1:1234/v1");
  });

  it("a refused URL shows why, keeps the saved one, and the box shows what is in effect", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "https://169.254.169.254/latest" } });
    fireEvent.blur(input);
    expect(useSettingsStore.getState().customBaseUrl).toBe("https://api.openai.com/v1");
    expect(input.value).toBe("https://api.openai.com/v1");
    const note = screen.getByTestId("base-url-note").textContent ?? "";
    expect(note).toMatch(/Not saved/);
    expect(note).toMatch(/169\.254\.169\.254/);
    expect(note).toMatch(/IP address/);
    expect(note).toMatch(/Still using https:\/\/api\.openai\.com\/v1/);
  });

  it("untrusted host: note points to Trusted custom hosts", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "https://gw.example.org/v1" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("base-url-note").textContent).toMatch(
      /gw\.example\.org.*Trusted custom hosts/,
    );
  });

  it("saves the draft if Settings closes while the field has focus", () => {
    const input = openCustom();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "https://llm.mycompany.com/v2" } });
    cleanup();
    expect(useSettingsStore.getState().customBaseUrl).toBe("https://llm.mycompany.com/v2");
  });

  it("warns when the saved Base URL is empty", () => {
    useSettingsStore.setState({ customBaseUrl: "" });
    openCustom();
    expect(screen.getByTestId("base-url-note").textContent).toMatch(/No Base URL saved/);
  });

  it("warns when a saved Base URL would not connect (e.g. host no longer trusted)", () => {
    useSettingsStore.setState({
      customBaseUrl: "https://gw.example.org/v1",
      customBaseUrlAllowlist: [],
    });
    openCustom();
    expect(screen.getByTestId("base-url-note").textContent).toMatch(
      /won't connect.*Trusted custom hosts/,
    );
  });

  it("reflects outside store changes while not focused", () => {
    const input = openCustom();
    act(() => useSettingsStore.getState().setCustomBaseUrl("http://localhost:8080/v1"));
    expect(input.value).toBe("http://localhost:8080/v1");
  });

  it("help text says when the value is saved", () => {
    openCustom();
    expect(screen.getByTestId("base-url-help").textContent).toMatch(
      /Saved when you press Enter or leave the field/,
    );
  });
});
