//! Cloud image generation (Grok Imagine / OpenAI Images). Mirrors
//! `src/ai/imagine.ts` and `src/ai/openaiImages.ts`. Always requests
//! `b64_json` and returns a `data:image/...;base64,...` URL — the WebView
//! never receives a remote image URL to fetch, and never sees the API key.

use super::{describe_http_error, parse_json_response, IMAGE_TIMEOUT};
use serde_json::Value;

pub const GROK_IMAGES_URL: &str = "https://api.x.ai/v1/images/generations";
pub const OPENAI_IMAGES_URL: &str = "https://api.openai.com/v1/images/generations";

/// Visualize prompt "kind" — matches `VisualizeKind` on the FE
/// (`"scene" | "portrait" | "cover"`, defaulting to `"scene"`).
///
/// The current `ai_image_generate` command takes an already-built `prompt`
/// (the FE Visualize flow formats it, mirroring `buildImagePrompt` in
/// `src/ai/imagine.ts`). This is ported 1:1 anyway so Rust owns the same
/// logic if/when the command grows a `kind` argument, and so both layers
/// are unit-tested against the same expected output.
#[allow(dead_code)]
pub fn build_image_prompt(user_prompt: &str, kind: &str) -> String {
    let prefix = match kind {
        "portrait" => {
            "Story subject reference illustration for a novel, clear subject, cinematic lighting. \
             Follow any Species constraints in the prompt exactly; do not default to a humanoid \
             bust or anthropomorphic pose unless the prompt requests it:"
        }
        "cover" => "Book cover art composition, dramatic, title-safe margins:",
        _ => "Fiction scene illustration, atmospheric, story-driven:",
    };
    let combined = format!("{prefix}\n\n{user_prompt}");
    // Mirror the FE's `.slice(0, 4000)` — a hard cut, no ellipsis.
    combined.chars().take(4000).collect()
}

fn extract_b64_json(data: &Value) -> Option<String> {
    data.get("data")?
        .get(0)?
        .get("b64_json")?
        .as_str()
        .map(|s| s.to_string())
}

fn generate_b64_image(
    url: &str,
    api_key: &str,
    model: &str,
    prompt: &str,
    extra_body: Option<Value>,
    provider_label: &str,
) -> Result<String, String> {
    let mut body = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "n": 1,
        "response_format": "b64_json",
    });
    if let Some(extra) = extra_body {
        if let (Some(obj), Some(extra_obj)) = (body.as_object_mut(), extra.as_object()) {
            for (k, v) in extra_obj {
                obj.insert(k.clone(), v.clone());
            }
        }
    }
    let json = serde_json::to_string(&body).map_err(|e| e.to_string())?;

    let response = ureq::post(url)
        .set("Content-Type", "application/json")
        .set("Authorization", &format!("Bearer {api_key}"))
        .timeout(IMAGE_TIMEOUT)
        .send_string(&json)
        .map_err(|e| describe_http_error(&format!("{provider_label} image"), e))?;

    let data = parse_json_response(response, &format!("{provider_label} image"))?;

    let b64 = extract_b64_json(&data)
        .ok_or_else(|| format!("{provider_label} image generation returned no image data"))?;
    Ok(format!("data:image/png;base64,{b64}"))
}

pub fn grok_image_generate(api_key: &str, model: &str, prompt: &str) -> Result<String, String> {
    generate_b64_image(GROK_IMAGES_URL, api_key, model, prompt, None, "Grok")
}

pub fn openai_image_generate(api_key: &str, model: &str, prompt: &str) -> Result<String, String> {
    generate_b64_image(
        OPENAI_IMAGES_URL,
        api_key,
        model,
        prompt,
        Some(serde_json::json!({ "size": "1024x1024" })),
        "OpenAI",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_image_prompt_uses_scene_prefix_by_default() {
        let prompt = build_image_prompt("a dark forest", "scene");
        assert!(prompt.starts_with("Fiction scene illustration"));
        assert!(prompt.ends_with("a dark forest"));
    }

    #[test]
    fn build_image_prompt_uses_portrait_prefix() {
        let prompt = build_image_prompt("a knight", "portrait");
        assert!(prompt.starts_with("Story subject reference illustration"));
    }

    #[test]
    fn build_image_prompt_uses_cover_prefix() {
        let prompt = build_image_prompt("epic saga", "cover");
        assert!(prompt.starts_with("Book cover art composition"));
    }

    #[test]
    fn build_image_prompt_falls_back_to_scene_for_unknown_kind() {
        let prompt = build_image_prompt("x", "unknown-kind");
        assert!(prompt.starts_with("Fiction scene illustration"));
    }

    #[test]
    fn build_image_prompt_truncates_to_4000_chars() {
        let long = "a".repeat(5000);
        let prompt = build_image_prompt(&long, "scene");
        assert_eq!(prompt.chars().count(), 4000);
    }

    #[test]
    fn extract_b64_json_reads_first_image() {
        let data: Value = serde_json::from_str(r#"{"data":[{"b64_json":"AAAA"}]}"#).unwrap();
        assert_eq!(extract_b64_json(&data), Some("AAAA".to_string()));
        assert_eq!(extract_b64_json(&serde_json::json!({"data":[]})), None);
        assert_eq!(
            extract_b64_json(&serde_json::json!({"data":[{"url":"https://x"}]})),
            None
        );
    }
}
