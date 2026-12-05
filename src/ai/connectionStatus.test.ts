import { describe, expect, it } from "vitest";
import {
  aiStatusChecking,
  cloudProviderKeyId,
  cloudProviderLabel,
  formatAiStatusLabel,
  isAiReady,
} from "@/ai/connectionStatus";
import { canUseAi } from "@/ai/canUseAi";
import type { AiProviderMode } from "@/ai/types";

describe("cloudProviderLabel", () => {
  it("maps known providers", () => {
    expect(cloudProviderLabel("grok")).toBe("Grok");
    expect(cloudProviderLabel("openai")).toBe("OpenAI");
    expect(cloudProviderLabel("anthropic")).toBe("Anthropic");
    expect(cloudProviderLabel("gemini")).toBe("Gemini");
  });
});

describe("cloudProviderKeyId", () => {
  it("matches Settings secret slots", () => {
    expect(cloudProviderKeyId("custom")).toBe("custom");
    expect(cloudProviderKeyId("openai")).toBe("openai");
    expect(cloudProviderKeyId("anthropic")).toBe("anthropic");
    expect(cloudProviderKeyId("grok")).toBe("grok");
    expect(cloudProviderKeyId("gemini")).toBe("gemini");
  });
});

describe("isAiReady (pure readiness)", () => {
  const modes: AiProviderMode[] = ["local", "cloud", "hybrid"];
  const cases: Array<{
    mode: AiProviderMode;
    ollamaConnected: boolean;
    cloudKeyPresent: boolean;
    ready: boolean;
  }> = [];
  for (const mode of modes) {
    for (const ollamaConnected of [false, true]) {
      for (const cloudKeyPresent of [false, true]) {
        let ready: boolean;
        // Cloud key wins in cloud/hybrid; Local mode never uses the key
        // without the explicit opt-in (privacy) — see the opt-in test below.
        if (mode === "local") ready = ollamaConnected;
        else if (cloudKeyPresent) ready = true;
        else if (mode === "cloud") ready = false;
        else ready = ollamaConnected;
        cases.push({ mode, ollamaConnected, cloudKeyPresent, ready });
      }
    }
  }

  it.each(cases)(
    "$mode ollama=$ollamaConnected key=$cloudKeyPresent → $ready",
    ({ mode, ollamaConnected, cloudKeyPresent, ready }) => {
      expect(
        isAiReady({ mode, ollamaConnected, cloudKeyPresent }),
      ).toBe(ready);
    },
  );

  it("never ready when Ollama down AND no cloud key (local/hybrid)", () => {
    expect(
      isAiReady({
        mode: "local",
        ollamaConnected: false,
        cloudKeyPresent: false,
      }),
    ).toBe(false);
    expect(
      isAiReady({
        mode: "local",
        ollamaConnected: false,
        cloudKeyPresent: true, // saved cloud key makes AI ready
        allowCloudFallback: true,
      }),
    ).toBe(true);
    expect(
      isAiReady({
        mode: "hybrid",
        ollamaConnected: false,
        cloudKeyPresent: false,
      }),
    ).toBe(false);
  });
});

describe("formatAiStatusLabel", () => {
  it("shows cloud provider and key status without Ollama", () => {
    expect(
      formatAiStatusLabel({
        mode: "cloud",
        cloudProvider: "grok",
        ollamaConnected: false,
        cloudKeyPresent: true,
      }),
    ).toEqual({
      state: "cloud-key",
      connected: true,
      pill: "Grok key ready",
      footer: "Grok · key on file",
    });

    expect(
      formatAiStatusLabel({
        mode: "cloud",
        cloudProvider: "openai",
        ollamaConnected: false,
        ollamaError: "connection refused",
        cloudKeyPresent: false,
      }).pill,
    ).toBe("OpenAI no key");
  });

  it("local mode with a key but no opt-in says the text stays on this computer", () => {
    const s = formatAiStatusLabel({
      mode: "local",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: true,
    });
    expect(s.connected).toBe(false);
    expect(s.detail).toMatch(/stays on this computer/);
  });

  it("shows cloud provider when local mode has a key, Ollama is down, and the writer opted in", () => {
    const cloudReady = formatAiStatusLabel({
      mode: "local",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: true,
      allowCloudFallback: true,
    });
    expect(cloudReady.detail).toMatch(/sent to Grok/);
    expect(cloudReady.pill).toBe("Grok key ready");
    expect(cloudReady.footer).toBe("Grok · key on file");
    expect(cloudReady.connected).toBe(true);
    expect(cloudReady.pill.toLowerCase()).not.toContain("offline");
  });

  it("keeps Ollama copy for local mode with no cloud key", () => {
    const offline = formatAiStatusLabel({
      mode: "local",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: false,
    });
    expect(offline.pill).toBe("Ollama offline");
    expect(offline.footer).toBe("Ollama offline");
    expect(offline.connected).toBe(false);
    expect(offline.detail ?? "").toMatch(/Install or start Ollama/i);
    expect(offline.detail ?? "").toMatch(/Settings → AI/);
    expect(offline.detail ?? "").toMatch(/model/i);
  });

  it("local mode ready only when Ollama is up", () => {
    const online = formatAiStatusLabel({
      mode: "local",
      cloudProvider: "grok",
      ollamaConnected: true,
      ollamaModel: "llama3.1:8b",
      cloudKeyPresent: false,
    });
    expect(online.connected).toBe(true);
    expect(online.pill).toMatch(/Local Mode/i);
    expect(online.pill).toMatch(/Ollama connected/i);
  });

  it("reports Hybrid · Cloud ready when Ollama is down but key is present (steady-state)", () => {
    const hybrid = formatAiStatusLabel({
      mode: "hybrid",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: true,
    });
    expect(hybrid.connected).toBe(true);
    expect(hybrid.pill).toBe("Hybrid · Cloud ready (Grok)");
    expect(hybrid.footer).toContain("Cloud ready");
    expect(hybrid.footer).toContain("Grok");
    // “fallback” is reserved for per-card History chips, not the readiness pill
    expect(hybrid.pill.toLowerCase()).not.toContain("fallback");
    expect(hybrid.footer.toLowerCase()).not.toContain("fallback");
    expect((hybrid.detail ?? "").toLowerCase()).not.toContain("fallback");
  });

  it("reports Hybrid offline when neither Ollama nor cloud key is available", () => {
    const hybrid = formatAiStatusLabel({
      mode: "hybrid",
      cloudProvider: "openai",
      ollamaConnected: false,
      cloudKeyPresent: false,
    });
    expect(hybrid.connected).toBe(false);
    expect(hybrid.pill).toBe("Hybrid · offline");
    expect(hybrid.detail ?? "").toMatch(/Install or start Ollama/i);
  });

  it("hybrid reports Local ready when Ollama is up", () => {
    const hybrid = formatAiStatusLabel({
      mode: "hybrid",
      cloudProvider: "grok",
      ollamaConnected: true,
      ollamaModel: "mistral:7b",
      cloudKeyPresent: false,
    });
    expect(hybrid.connected).toBe(true);
    expect(hybrid.pill).toBe("Hybrid · Local ready");
    expect(hybrid.footer).toBe("mistral:7b · local");
  });
});

describe("canUseAi ↔ formatAiStatusLabel.connected parity", () => {
  const modes: AiProviderMode[] = ["local", "cloud", "hybrid"];

  for (const mode of modes) {
    for (const ollamaConnected of [false, true]) {
      for (const cloudKeyPresent of [false, true]) {
        it(`${mode} ollama=${ollamaConnected} key=${cloudKeyPresent}`, () => {
          const ready = canUseAi({
            aiMode: mode,
            ollamaConnected,
            cloudKeyPresent,
          });
          const status = formatAiStatusLabel({
            mode,
            cloudProvider: "grok",
            ollamaConnected,
            cloudKeyPresent,
          });
          expect(status.connected).toBe(ready);
          expect(isAiReady({ mode, ollamaConnected, cloudKeyPresent })).toBe(
            ready,
          );
        });
      }
    }
  }
});

describe("aiStatusChecking / formatAiStatusLabel pending", () => {
  it("local mode stays Checking… until the cloud key probe has settled", () => {
    expect(
      aiStatusChecking({
        mode: "local",
        ready: false,
        ollamaChecking: false,
        cloudChecking: false,
        cloudProviderChecked: false,
      }),
    ).toBe(true);
  });

  it("cloud mode stays Checking… until the key probe has settled", () => {
    expect(
      aiStatusChecking({
        mode: "cloud",
        ready: false,
        ollamaChecking: false,
        cloudChecking: false,
        cloudProviderChecked: false,
      }),
    ).toBe(true);
    expect(
      aiStatusChecking({
        mode: "cloud",
        ready: false,
        ollamaChecking: false,
        cloudChecking: true,
        cloudProviderChecked: true,
      }),
    ).toBe(true);
    expect(
      aiStatusChecking({
        mode: "cloud",
        ready: false,
        ollamaChecking: false,
        cloudChecking: false,
        cloudProviderChecked: true,
      }),
    ).toBe(false);

    const pending = formatAiStatusLabel({
      mode: "cloud",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: false,
      checking: true,
    });
    expect(pending.checking).toBe(true);
    expect(pending.connected).toBe(false);
    expect(pending.pill).toBe("Checking…");
    expect(pending.pill.toLowerCase()).not.toContain("offline");
    expect(pending.pill.toLowerCase()).not.toContain("no key");
  });

  it("does not claim Checking when already ready", () => {
    expect(
      aiStatusChecking({
        mode: "cloud",
        ready: true,
        ollamaChecking: true,
        cloudChecking: true,
        cloudProviderChecked: false,
      }),
    ).toBe(false);
    const ready = formatAiStatusLabel({
      mode: "cloud",
      cloudProvider: "grok",
      ollamaConnected: false,
      cloudKeyPresent: true,
      checking: true,
    });
    expect(ready.connected).toBe(true);
    expect(ready.pill).toBe("Grok key ready");
    expect(ready.checking).toBeUndefined();
  });
});
