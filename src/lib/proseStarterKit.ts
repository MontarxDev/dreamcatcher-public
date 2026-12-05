import StarterKit from "@tiptap/starter-kit";

/**
 * Only explicit web URLs may become links while typing or pasting.
 *
 * TipTap's default `shouldAutoLink` accepts bare domains, so prose where a
 * period glues two words ("stern.At" — `.at` is a real TLD — "notes.md",
 * "example.com") turned into `<a href="http://stern.At">` (live-pass 6648a8a).
 * Fiction is full of "end.The" moments; require `http(s)://` or `www.`.
 */
export function shouldAutoLinkProse(url: string): boolean {
  return /^(?:https?:\/\/|www\.)[^\s.]/i.test(url);
}

/**
 * StarterKit as configured for the manuscript editor. Kept in one place so
 * tests exercise the exact extension options the app ships.
 */
export function buildProseStarterKit() {
  return StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: {
      autolink: true,
      linkOnPaste: true,
      shouldAutoLink: shouldAutoLinkProse,
    },
  });
}
