import { describe, expect, it } from "vitest";
import {
  isAllowedCloudBaseUrl,
  isAllowedOllamaBaseUrl,
  isBuiltinCloudHost,
  isLoopbackHostname,
  isSafeImageSrc,
  cloudBaseUrlRejection,
  sanitizeTrustedHosts,
} from "./urlAllowlist";

describe("isLoopbackHostname", () => {
  it("accepts localhost forms", () => {
    expect(isLoopbackHostname("localhost")).toBe(true);
    expect(isLoopbackHostname("127.0.0.1")).toBe(true);
    expect(isLoopbackHostname("::1")).toBe(true);
    expect(isLoopbackHostname("[::1]")).toBe(true);
  });

  it("rejects LAN / public hosts", () => {
    expect(isLoopbackHostname("192.168.1.1")).toBe(false);
    expect(isLoopbackHostname("ollama.example.com")).toBe(false);
    expect(isLoopbackHostname("169.254.169.254")).toBe(false);
  });
});

describe("isAllowedOllamaBaseUrl", () => {
  it("allows loopback http(s)", () => {
    expect(isAllowedOllamaBaseUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isAllowedOllamaBaseUrl("http://localhost:11434/")).toBe(true);
    expect(isAllowedOllamaBaseUrl("https://127.0.0.1:11434")).toBe(true);
  });

  it("rejects remote / credentialed / bad schemes", () => {
    expect(isAllowedOllamaBaseUrl("http://192.168.0.5:11434")).toBe(false);
    expect(isAllowedOllamaBaseUrl("https://evil.example/api")).toBe(false);
    expect(isAllowedOllamaBaseUrl("http://user:pass@127.0.0.1:11434")).toBe(
      false,
    );
    expect(isAllowedOllamaBaseUrl("file:///etc/passwd")).toBe(false);
    expect(isAllowedOllamaBaseUrl("not a url")).toBe(false);
  });
});

describe("isAllowedCloudBaseUrl (SEC-001)", () => {
  it("allows builtin https and loopback http", () => {
    expect(isAllowedCloudBaseUrl("https://api.openai.com/v1")).toBe(true);
    expect(isAllowedCloudBaseUrl("https://api.x.ai/v1")).toBe(true);
    expect(isAllowedCloudBaseUrl("https://openrouter.ai/api/v1")).toBe(true);
    expect(isAllowedCloudBaseUrl("https://api.together.xyz/v1")).toBe(true);
    expect(isAllowedCloudBaseUrl("https://api.fireworks.ai/inference/v1")).toBe(
      true,
    );
    expect(isAllowedCloudBaseUrl("https://api.groq.com/openai/v1")).toBe(true);
    expect(
      isAllowedCloudBaseUrl(
        "https://my-resource.openai.azure.com/openai/deployments/x",
      ),
    ).toBe(true);
    expect(isAllowedCloudBaseUrl("http://127.0.0.1:8080/v1")).toBe(true);
  });

  it("rejects arbitrary https evil hosts and http to public hosts", () => {
    expect(isAllowedCloudBaseUrl("https://evil.example/v1")).toBe(false);
    expect(isAllowedCloudBaseUrl("https://attacker.test/steal")).toBe(false);
    expect(isAllowedCloudBaseUrl("http://api.openai.com/v1")).toBe(false);
    expect(isAllowedCloudBaseUrl("https://user:pass@evil.test")).toBe(false);
  });

  it("rejects IP literals, metadata, and .local", () => {
    expect(isAllowedCloudBaseUrl("https://169.254.169.254/latest")).toBe(false);
    expect(isAllowedCloudBaseUrl("https://192.168.1.10/v1")).toBe(false);
    expect(isAllowedCloudBaseUrl("https://10.0.0.5/v1")).toBe(false);
    expect(isAllowedCloudBaseUrl("https://evil.local/v1")).toBe(false);
    expect(
      isAllowedCloudBaseUrl("https://metadata.google.internal/computeMetadata/v1"),
    ).toBe(false);
  });

  it("allows exact-match extra hosts only", () => {
    expect(
      isAllowedCloudBaseUrl("https://llm.mycompany.com/v1", [
        "llm.mycompany.com",
      ]),
    ).toBe(true);
    expect(
      isAllowedCloudBaseUrl("https://evil.llm.mycompany.com/v1", [
        "llm.mycompany.com",
      ]),
    ).toBe(false);
    expect(
      isAllowedCloudBaseUrl("https://169.254.169.254/", ["169.254.169.254"]),
    ).toBe(false);
    expect(
      isAllowedCloudBaseUrl("http://llm.mycompany.com/v1", [
        "llm.mycompany.com",
      ]),
    ).toBe(false);
  });

  it("azure suffix requires a single resource label", () => {
    expect(isBuiltinCloudHost("contoso.openai.azure.com")).toBe(true);
    expect(isBuiltinCloudHost("openai.azure.com")).toBe(false);
    expect(isBuiltinCloudHost("evil.contoso.openai.azure.com")).toBe(false);
  });
});

describe("isSafeImageSrc", () => {
  it("allows data:image and blob", () => {
    expect(
      isSafeImageSrc("data:image/png;base64,iVBORw0KGgo="),
    ).toBe(true);
    expect(isSafeImageSrc("data:image/jpeg;base64,/9j/")).toBe(true);
    expect(isSafeImageSrc("blob:http://localhost/abc")).toBe(true);
  });

  it("rejects remote / file / javascript", () => {
    expect(isSafeImageSrc("https://evil.example/x.png")).toBe(false);
    expect(isSafeImageSrc("http://127.0.0.1/x.png")).toBe(false);
    expect(isSafeImageSrc("file:///home/user/secrets.json")).toBe(false);
    expect(isSafeImageSrc("javascript:alert(1)")).toBe(false);
    expect(isSafeImageSrc("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
  });
});

describe("sanitizeTrustedHosts (SEC-001 trusted custom hosts)", () => {
  it("keeps exact hostnames and drops IP literals / .local (harness store-clean-ip-local)", () => {
    const r = sanitizeTrustedHosts(["evil.local", "169.254.169.254", "ok.example.com"]);
    expect(r.hosts).toEqual(["ok.example.com"]);
    expect(r.dropped.map((d) => d.entry)).toEqual(["evil.local", "169.254.169.254"]);
    expect(r.dropped[0].reason).toMatch(/\.local/);
    expect(r.dropped[1].reason).toMatch(/IP address/);
  });

  it("drops every IP literal shape, including LAN, IPv6 and numeric shorthands", () => {
    for (const ip of [
      "10.0.0.5",
      "192.168.1.10",
      "172.16.0.1",
      "8.8.8.8",
      "[fe80::1]",
      "fd00::1",
      "2001:db8::1",
      "0xa9fea9fe", // 169.254.169.254 in hex
      "2852039166", // 169.254.169.254 as a single decimal
      "169.254",
    ]) {
      const r = sanitizeTrustedHosts([ip]);
      expect(r.hosts, ip).toEqual([]);
      expect(r.dropped[0]?.reason, ip).toMatch(/IP address/);
    }
  });

  it("drops loopback entries with an 'always allowed' note (local proxies need no entry)", () => {
    const r = sanitizeTrustedHosts(["localhost", "127.0.0.1", "[::1]", "127.0.0.2"]);
    expect(r.hosts).toEqual([]);
    expect(r.dropped).toHaveLength(4);
    for (const d of r.dropped) expect(d.reason).toMatch(/always allowed/);
    // …and loopback still works as a Custom base without any entry.
    expect(isAllowedCloudBaseUrl("http://127.0.0.1:8080/v1", [])).toBe(true);
    expect(isAllowedCloudBaseUrl("http://localhost:1234/v1", [])).toBe(true);
  });

  it("drops cloud-metadata hosts", () => {
    const r = sanitizeTrustedHosts(["metadata.google.internal"]);
    expect(r.hosts).toEqual([]);
    expect(r.dropped[0].reason).toMatch(/metadata/);
  });

  it("drops URLs, ports, paths, credentials and wildcards with a specific reason", () => {
    const r = sanitizeTrustedHosts([
      "https://llm.acme.io/v1",
      "llm.acme.io:8443",
      "llm.acme.io/v1",
      "user@llm.acme.io",
      "*.acme.io",
      "two words.com",
    ]);
    expect(r.hosts).toEqual([]);
    expect(r.dropped.map((d) => d.entry)).toEqual([
      "https://llm.acme.io/v1",
      "llm.acme.io:8443",
      "llm.acme.io/v1",
      "user@llm.acme.io",
      "*.acme.io",
      "two words.com",
    ]);
    expect(r.dropped[0].reason).toMatch(/hostname only/);
    expect(r.dropped[4].reason).toMatch(/[Ww]ildcard/);
  });

  it("normalizes case / whitespace, skips blanks silently and de-duplicates", () => {
    const r = sanitizeTrustedHosts(["  LLM.MyCompany.com ", "", "   ", "llm.mycompany.com", "api.example.net"]);
    expect(r.hosts).toEqual(["llm.mycompany.com", "api.example.net"]);
    expect(r.dropped).toEqual([]);
  });

  it("stores IDN hosts in the punycode form the URL parser compares against", () => {
    const r = sanitizeTrustedHosts(["bücher.example"]);
    expect(r.hosts).toEqual(["xn--bcher-kva.example"]);
    expect(isAllowedCloudBaseUrl("https://bücher.example/v1", r.hosts)).toBe(true);
  });

  it("ignores non-string junk from hand-edited persisted settings", () => {
    const r = sanitizeTrustedHosts([42, null, { host: "x" }, "ok.example.com"] as unknown[]);
    expect(r.hosts).toEqual(["ok.example.com"]);
  });

  it("every kept host is actually usable as an https Custom base", () => {
    const r = sanitizeTrustedHosts(["llm.mycompany.com", "gateway", "api.openai.com"]);
    for (const h of r.hosts) {
      expect(isAllowedCloudBaseUrl(`https://${h}/v1`, r.hosts), h).toBe(true);
    }
  });
});

describe("isAllowedCloudBaseUrl trailing-dot hosts", () => {
  it("a trailing dot cannot smuggle .local / metadata past the block list", () => {
    expect(isAllowedCloudBaseUrl("https://evil.local./v1", ["evil.local."])).toBe(false);
    expect(
      isAllowedCloudBaseUrl("https://metadata.google.internal./x", ["metadata.google.internal."]),
    ).toBe(false);
  });
});

describe("cloudBaseUrlRejection (why a Custom Base URL is refused)", () => {
  const extras = ["llm.mycompany.com"];

  it("returns null exactly when isAllowedCloudBaseUrl allows the URL", () => {
    for (const u of [
      "https://api.openai.com/v1",
      "https://contoso.openai.azure.com/openai",
      "https://llm.mycompany.com/v1",
      "https://llm.mycompany.com:8443/v1",
      "http://127.0.0.1:1234/v1",
      "https://localhost:8443/v1",
      "http://[::1]:8080/v1",
      "https://evil.example/v1",
      "http://llm.mycompany.com/v1",
      "https://169.254.169.254/latest",
      "https://10.0.0.5/v1",
      "https://evil.local/v1",
      "https://evil.local./v1",
      "https://metadata.google.internal/x",
      "https://user:pass@api.openai.com/v1",
      "ftp://api.openai.com/",
      "h",
      "https:",
      "not a url",
      "",
    ]) {
      expect(cloudBaseUrlRejection(u, extras) === null, u).toBe(
        u.trim() !== "" && isAllowedCloudBaseUrl(u, extras),
      );
    }
  });

  it("gives a specific reason for each refusal", () => {
    expect(cloudBaseUrlRejection("h", extras)).toMatch(/not a valid URL/);
    expect(cloudBaseUrlRejection("ftp://api.openai.com/", extras)).toMatch(/https:\/\//);
    expect(cloudBaseUrlRejection("https://user:pass@api.openai.com/v1", extras)).toMatch(
      /user:password@/,
    );
    expect(cloudBaseUrlRejection("http://llm.mycompany.com/v1", extras)).toMatch(
      /http:\/\/ is only allowed for localhost/,
    );
    expect(cloudBaseUrlRejection("https://169.254.169.254/latest", extras)).toMatch(/IP address/);
    expect(cloudBaseUrlRejection("https://[fd00::1]/v1", extras)).toMatch(/IP address/);
    expect(cloudBaseUrlRejection("https://evil.local/v1", extras)).toMatch(/\.local/);
    expect(cloudBaseUrlRejection("https://metadata.google.internal/x", extras)).toMatch(
      /metadata/,
    );
    expect(cloudBaseUrlRejection("https://gw.example.org/v1", extras)).toMatch(
      /gw\.example\.org.*Trusted custom hosts/,
    );
    expect(cloudBaseUrlRejection("", extras)).toMatch(/empty/);
  });
});
