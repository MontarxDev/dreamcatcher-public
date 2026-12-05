# Design: OS keyring + Rust AI HTTP proxy

## Goals

1. Store API keys in the OS Secret Service (libsecret / GNOME Keyring on Linux Mint), migrate off plaintext `secrets.json`.
2. Move all **cloud** AI HTTP into Rust so the WebView never receives key material (`secrets_get_key` removed from IPC).

## MVP scope

| In | Out |
|----|-----|
| Keyring backend + migrate `secrets.json` → `.migrated` | Stronghold |
| Fallback to 0600 file if Secret Service unavailable | Multi-OS CI matrix |
| Rust `ai_chat` / stream events / list / test / images | Ollama via Rust (FE loopback OK) |
| FE adapters call proxy; delete `getSecretKey` usage in Tauri path | Vite browser path may keep memory keys |
| Rust URL allowlist mirroring FE | CSP lockdown to drop `https:` connect-src |

## Keyring

- Crate: `keyring`
- Service: `com.dreamcatcher.desktop`
- Account: provider id (`grok`, `openai`, `anthropic`, `gemini`, `custom`)
- Internal Rust `get_key` remains for the proxy; IPC `secrets_get_key` is removed
- On Secret Service failure: fall back to existing file store (log once); still never expose keys to FE

## Proxy commands

- `ai_chat` (+ `ai://chat-token` events, cumulative text)
- `ai_list_models`, `ai_test_connection`
- `ai_image_generate` → always data URL / b64 to FE

## Trust locks

Unchanged: manuscript apply flow, World Map auto-apply, Replace allowlist, secrets never in SQLite/exports.
