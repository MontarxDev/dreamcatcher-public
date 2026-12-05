/**
 * Fetch a remote image once and return a data:image URL for in-app storage.
 * History / editor / lightbox only accept data: or blob: (see isSafeImageSrc).
 */
export async function fetchImageAsDataUrl(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Invalid image URL from provider");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Image URL must be http(s)");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Image URL must not include credentials");
  }

  const res = await fetch(url, { signal, redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Image download failed: HTTP ${res.status}`);
  }
  const mime = (res.headers.get("content-type") || "image/png")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!mime || !mime.startsWith("image/")) {
    throw new Error("Provider returned a non-image response");
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0) throw new Error("Empty image response");
  if (buf.byteLength > 25 * 1024 * 1024) {
    throw new Error("Image too large (>25 MB)");
  }
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}
