/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

const reset = () =>
  useSettingsStore.setState({
    customBaseUrl: "https://api.openai.com/v1",
    customBaseUrlAllowlist: [],
    customBaseUrlAllowlistDropped: [],
    customBaseUrlRefused: null,
  });

describe("settingsStore Custom Base URL refusals (SEC-001)", () => {
  afterEach(() => {
    reset();
    localStorage.removeItem("dreamcatcher.settings");
  });

  it("a refused URL keeps the saved one and records the value + reason", () => {
    reset();
    useSettingsStore.getState().setCustomBaseUrl("https://evil.example/v1");
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("https://api.openai.com/v1");
    expect(s.customBaseUrlRefused?.value).toBe("https://evil.example/v1");
    expect(s.customBaseUrlRefused?.reason).toMatch(/Trusted custom hosts/);
    expect(s.customBaseUrlRefused?.cleared).toBeFalsy();
  });

  it("an accepted URL clears the refusal note", () => {
    reset();
    const st = useSettingsStore.getState();
    st.setCustomBaseUrl("https://10.0.0.5/v1");
    expect(useSettingsStore.getState().customBaseUrlRefused).not.toBeNull();
    st.setCustomBaseUrl("http://127.0.0.1:1234/v1");
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("http://127.0.0.1:1234/v1");
    expect(s.customBaseUrlRefused).toBeNull();
  });

  it("empty clears the Base URL (no refusal)", () => {
    reset();
    useSettingsStore.getState().setCustomBaseUrl("   ");
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("");
    expect(s.customBaseUrlRefused).toBeNull();
  });

  it("removing its host from Trusted custom hosts clears the Base URL with a note", () => {
    reset();
    const st = useSettingsStore.getState();
    st.setCustomBaseUrlAllowlist(["llm.mycompany.com"]);
    st.setCustomBaseUrl("https://llm.mycompany.com/v1");
    st.setCustomBaseUrlAllowlist([]);
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("");
    expect(s.customBaseUrlRefused?.value).toBe("https://llm.mycompany.com/v1");
    expect(s.customBaseUrlRefused?.cleared).toBe(true);
    expect(s.customBaseUrlRefused?.reason).toMatch(/Trusted custom hosts/);
  });

  it("load that clears a blocked saved Base URL says so", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: { customBaseUrl: "https://169.254.169.254/latest", customBaseUrlAllowlist: [] },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("");
    expect(s.customBaseUrlRefused?.value).toBe("https://169.254.169.254/latest");
    expect(s.customBaseUrlRefused?.reason).toMatch(/IP address/);
    expect(s.customBaseUrlRefused?.cleared).toBe(true);
  });

  it("the refusal note is never persisted", () => {
    reset();
    useSettingsStore.getState().setCustomBaseUrl("https://evil.example/v1");
    useSettingsStore.getState().setCustomModel("gpt-4o-mini"); // force a persist write
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state.customBaseUrlRefused).toBeUndefined();
  });
});
