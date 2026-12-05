/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";
import { getAiSettings } from "@/ai/router";

const reset = () =>
  useSettingsStore.setState({
    customBaseUrl: "",
    customBaseUrlAllowlist: [],
    customBaseUrlAllowlistDropped: [],
  });

describe("settingsStore Trusted custom hosts (SEC-001)", () => {
  afterEach(() => {
    reset();
    localStorage.removeItem("dreamcatcher.settings");
  });

  it("setter strips IP literals and .local, keeps exact hostnames (QA SEC-001-store-clean-ip-local)", () => {
    useSettingsStore
      .getState()
      .setCustomBaseUrlAllowlist(["evil.local", "169.254.169.254", "ok.example.com"]);
    const s = useSettingsStore.getState();
    expect(s.customBaseUrlAllowlist).toEqual(["ok.example.com"]);
    expect(s.customBaseUrlAllowlistDropped.map((d) => d.entry)).toEqual([
      "evil.local",
      "169.254.169.254",
    ]);
  });

  it("dropped note clears once the list is clean again", () => {
    const st = useSettingsStore.getState();
    st.setCustomBaseUrlAllowlist(["10.0.0.5"]);
    expect(useSettingsStore.getState().customBaseUrlAllowlistDropped).toHaveLength(1);
    st.setCustomBaseUrlAllowlist(["llm.mycompany.com"]);
    expect(useSettingsStore.getState().customBaseUrlAllowlistDropped).toEqual([]);
  });

  it("only the sanitized list reaches the AI runtime (and so the Rust proxy)", () => {
    useSettingsStore
      .getState()
      .setCustomBaseUrlAllowlist(["169.254.169.254", "llm.mycompany.com"]);
    expect(getAiSettings().customBaseUrlAllowlist).toEqual(["llm.mycompany.com"]);
  });

  it("does not persist the dropped-note (UI-only state)", () => {
    useSettingsStore.getState().setCustomBaseUrlAllowlist(["evil.local", "ok.example.com"]);
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state.customBaseUrlAllowlist).toEqual(["ok.example.com"]);
    expect(saved.state.customBaseUrlAllowlistDropped).toBeUndefined();
  });

  it("migrates older persisted lists on load: strips IPs / .local and reports them", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: {
          customBaseUrlAllowlist: ["evil.local", "169.254.169.254", "OK.Example.com", 7],
        },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.customBaseUrlAllowlist).toEqual(["ok.example.com"]);
    expect(s.customBaseUrlAllowlistDropped.map((d) => d.entry)).toEqual([
      "evil.local",
      "169.254.169.254",
    ]);
  });

  it("load clears a persisted Custom base URL that is no longer allowed by the cleaned list", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: {
          customBaseUrl: "https://169.254.169.254/latest",
          customBaseUrlAllowlist: ["169.254.169.254"],
        },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.customBaseUrlAllowlist).toEqual([]);
    expect(s.customBaseUrl).toBe("");
  });

  it("load keeps a loopback / trusted Custom base URL (local LLM proxies keep working)", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: {
          customBaseUrl: "http://127.0.0.1:1234/v1",
          customBaseUrlAllowlist: ["llm.mycompany.com"],
        },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.customBaseUrl).toBe("http://127.0.0.1:1234/v1");
    expect(s.customBaseUrlAllowlist).toEqual(["llm.mycompany.com"]);
    expect(s.customBaseUrlAllowlistDropped).toEqual([]);
  });
});

describe("settingsStore Trusted custom hosts load: untrusted-but-valid base", () => {
  it("keeps a persisted https base on a normal hostname even if not yet trusted", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: { customBaseUrl: "https://gw.example.org/v1", customBaseUrlAllowlist: [] },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().customBaseUrl).toBe("https://gw.example.org/v1");
    useSettingsStore.setState({ customBaseUrl: "" });
    localStorage.removeItem("dreamcatcher.settings");
  });
});
