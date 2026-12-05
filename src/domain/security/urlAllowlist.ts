/**
 * URL / endpoint allowlists for desktop trust boundaries.
 * Keeps API keys and WebView fetches from being pointed at arbitrary hosts.
 * Mirrors `src-tauri/src/ai/url_allowlist.rs` (SEC-001).
 */

/** Well-known OpenAI-compatible API hosts (exact hostname match). */
export const BUILTIN_CLOUD_HOSTS = [
  "api.openai.com",
  "api.x.ai",
  "openrouter.ai",
  "api.openrouter.ai",
  "api.together.xyz",
  "api.together.ai",
  "api.fireworks.ai",
  "api.groq.com",
  "api.deepinfra.com",
  "api.mistral.ai",
  "api.perplexity.ai",
  "api.deepseek.com",
  "api.cerebras.ai",
] as const;

const AZURE_OPENAI_SUFFIX = ".openai.azure.com";

/** True when hostname is loopback (IPv4 / IPv6 / localhost). */
export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "0.0.0.0"
  );
}

export function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
}

export function isBuiltinCloudHost(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  if ((BUILTIN_CLOUD_HOSTS as readonly string[]).includes(h)) return true;
  if (h.length > AZURE_OPENAI_SUFFIX.length && h.endsWith(AZURE_OPENAI_SUFFIX)) {
    const resource = h.slice(0, h.length - AZURE_OPENAI_SUFFIX.length);
    return (
      resource.length > 0 &&
      !resource.includes(".") &&
      /^[a-z0-9-]+$/i.test(resource)
    );
  }
  return false;
}

export function isExtraAllowedHost(
  hostname: string,
  extraHosts: readonly string[] | undefined,
): boolean {
  const h = normalizeHostname(hostname);
  if (!h || !extraHosts?.length) return false;
  return extraHosts.some((e) => normalizeHostname(e) === h);
}

/** IP literals (non-loopback), `.local`, metadata — blocked for Custom bases. */
export function isBlockedCloudHostname(hostname: string): boolean {
  // A single trailing dot is the same DNS name ("evil.local." === "evil.local").
  const h = normalizeHostname(hostname).replace(/\.$/, "");
  if (!h) return true;
  if (h === "metadata.google.internal" || h.endsWith(".local")) return true;

  // IPv4 dotted-decimal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split(".").map((p) => Number(p));
    if (parts.every((n) => n >= 0 && n <= 255)) {
      if (parts[0] === 127 || (parts[0] === 0 && parts[1] === 0 && parts[2] === 0 && parts[3] === 0)) {
        return false; // loopback handled by caller
      }
      return true;
    }
  }
  // Bare IPv6 (no brackets after normalize)
  if (h.includes(":")) {
    if (h === "::1") return false;
    return true;
  }
  return false;
}

/**
 * Ollama base URL must be http(s) to loopback only.
 * Blocks SSRF / LAN probing via settings or compromised webview.
 */
export function isAllowedOllamaBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  return isLoopbackHostname(url.hostname);
}

/**
 * Custom OpenAI-compatible endpoints (SEC-001).
 * https to built-in / extra-allowlisted / loopback hosts; http only to loopback.
 * Rejects credentials-in-URL, IP literals, `.local`, metadata.
 */
export function isAllowedCloudBaseUrl(
  raw: string,
  extraHosts?: readonly string[],
): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  const host = url.hostname;
  if (!host) return false;

  if (isLoopbackHostname(host)) {
    return url.protocol === "http:" || url.protocol === "https:";
  }

  if (url.protocol !== "https:") return false;
  if (isBlockedCloudHostname(host)) return false;
  return isBuiltinCloudHost(host) || isExtraAllowedHost(host, extraHosts);
}

/** One Trusted custom hosts entry that was not saved, with a user-facing reason. */
export interface DroppedTrustedHost {
  entry: string;
  reason: string;
}

export interface SanitizedTrustedHosts {
  /** Canonical exact hostnames that are kept (and sent to the Rust proxy). */
  hosts: string[];
  /** Entries that were not saved, in input order. */
  dropped: DroppedTrustedHost[];
}

export const TRUSTED_HOST_DROP_REASONS = {
  ip: "IP addresses aren't allowed; use a hostname",
  loopback: "localhost / 127.0.0.1 are always allowed; no entry needed",
  local: ".local names aren't allowed",
  metadata: "cloud metadata hosts aren't allowed",
  notBare: "enter the hostname only (no https://, port or path)",
  wildcard: "wildcards aren't supported; list each exact hostname",
  invalid: "not a valid hostname",
} as const;

type TrustedHostVerdict = { host: string } | { reason: string };

function classifyTrustedHost(entry: string): TrustedHostVerdict {
  const R = TRUSTED_HOST_DROP_REASONS;
  const lower = entry.toLowerCase();
  if (/\s/.test(lower)) return { reason: R.invalid };
  if (lower.includes("*")) return { reason: R.wildcard };
  const bare = lower.replace(/^\[|\]$/g, "");
  if (bare.includes(":")) {
    // Either an IPv6 literal or something with a scheme / port.
    try {
      const v6 = new URL(`https://[${bare}]/`).hostname;
      return { reason: isLoopbackHostname(v6) ? R.loopback : R.ip };
    } catch {
      return { reason: R.notBare };
    }
  }
  if (/[/@?#\\]/.test(bare)) return { reason: R.notBare };
  let canonical: string;
  try {
    // WHATWG URL canonicalizes exactly like the Base URL check will:
    // numeric / hex IPv4 shorthands → dotted quad, IDN → punycode.
    canonical = new URL(`https://${bare}/`).hostname;
  } catch {
    return { reason: R.invalid };
  }
  if (!canonical) return { reason: R.invalid };
  const noDot = canonical.replace(/\.$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(noDot)) {
    return {
      reason: noDot.startsWith("127.") || noDot === "0.0.0.0" ? R.loopback : R.ip,
    };
  }
  if (noDot === "localhost") return { reason: R.loopback };
  if (noDot.endsWith(".local")) return { reason: R.local };
  if (noDot === "metadata.google.internal") return { reason: R.metadata };
  if (isBlockedCloudHostname(canonical)) return { reason: R.ip };
  return { host: canonical };
}

/**
 * Trusted custom hosts (SEC-001): keep exact, canonical hostnames only.
 * Drops IP literals (LAN, link-local 169.254.x.x, IPv6, numeric shorthands),
 * `.local`, cloud-metadata hosts, URLs / ports / paths / wildcards, and
 * loopback (always allowed without an entry). Blank lines are skipped and
 * duplicates collapsed silently. Mirrors `sanitize_trusted_hosts` in
 * `src-tauri/src/ai/url_allowlist.rs`.
 */
export function sanitizeTrustedHosts(entries: readonly unknown[]): SanitizedTrustedHosts {
  const hosts: string[] = [];
  const dropped: DroppedTrustedHost[] = [];
  for (const raw of entries) {
    if (typeof raw !== "string") continue;
    const entry = raw.trim();
    if (!entry) continue;
    const v = classifyTrustedHost(entry);
    if ("host" in v) {
      if (!hosts.includes(v.host)) hosts.push(v.host);
    } else if (!dropped.some((d) => d.entry === entry)) {
      dropped.push({ entry, reason: v.reason });
    }
  }
  return { hosts, dropped };
}

/**
 * Why a Custom Base URL is refused, or `null` when `isAllowedCloudBaseUrl`
 * would accept it. Same order of checks, so the two never disagree (pinned by
 * tests); used for honest inline notes in Settings.
 */
export function cloudBaseUrlRejection(
  raw: string,
  extraHosts?: readonly string[],
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Base URL is empty";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return "not a valid URL — include https:// and the host";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "must start with https:// (or http:// for localhost / 127.0.0.1)";
  }
  if (url.username || url.password) {
    return "remove the user:password@ part — keys go in the API key field";
  }
  const host = url.hostname;
  if (!host) return "not a valid URL — include https:// and the host";
  if (isLoopbackHostname(host)) return null;
  if (url.protocol !== "https:") {
    return "http:// is only allowed for localhost / 127.0.0.1 — use https:// (API keys are never sent over http://)";
  }
  if (isBlockedCloudHostname(host)) {
    const h = normalizeHostname(host).replace(/\.$/, "");
    if (h.endsWith(".local")) return TRUSTED_HOST_DROP_REASONS.local;
    if (h === "metadata.google.internal") return TRUSTED_HOST_DROP_REASONS.metadata;
    return TRUSTED_HOST_DROP_REASONS.ip;
  }
  if (isBuiltinCloudHost(host) || isExtraAllowedHost(host, extraHosts)) return null;
  return `${normalizeHostname(host)} isn't a built-in provider — add it under Trusted custom hosts first`;
}

export const CLOUD_BASE_URL_ERROR =
  "Custom API base URL must be https:// to an allowlisted host (OpenAI, OpenRouter, Together, Fireworks, Groq, …), an exact host from Settings → AI → Trusted custom hosts, or http://127.0.0.1 / localhost for local proxies. IP literals, .local, and metadata hosts are blocked. API keys are never sent over http://.";

/**
 * Image / media URLs safe to put in <img src> or TipTap.
 * Allows data:image/* and blob:; rejects http(s), file:, javascript:, etc.
 */
export function isSafeImageSrc(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  const s = raw.trim();
  if (!s) return false;
  if (/^blob:/i.test(s)) return true;
  // data:image/png;base64,... (also jpeg/webp/gif/svg+xml)
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(s)) return true;
  return false;
}
