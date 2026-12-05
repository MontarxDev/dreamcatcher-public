import { describe, expect, it } from "vitest";
import {
  countWhisperWindows,
  mergeOverlapText,
  WHISPER_WINDOW_SAMPLES,
} from "@/domain/stt/chunkMerge";

describe("mergeOverlapText", () => {
  it("merges overlapping suffixes", () => {
    expect(
      mergeOverlapText(
        "Hello there friend",
        "there friend how are you",
      ),
    ).toBe("Hello there friend how are you");
  });

  it("appends when no overlap", () => {
    expect(mergeOverlapText("One two", "three four")).toBe("One two three four");
  });

  it("handles empty sides", () => {
    expect(mergeOverlapText("", "Hi")).toBe("Hi");
    expect(mergeOverlapText("Hi", "")).toBe("Hi");
  });
});

describe("countWhisperWindows", () => {
  it("counts single short clip", () => {
    expect(countWhisperWindows(16000)).toBe(1);
  });

  it("counts long audio", () => {
    expect(countWhisperWindows(WHISPER_WINDOW_SAMPLES)).toBe(1);
    expect(countWhisperWindows(WHISPER_WINDOW_SAMPLES + 1)).toBe(2);
  });
});

describe("mergeOverlapText — repeats vs overlap", () => {
  it("ignores punctuation/case differences when finding the overlap", () => {
    expect(
      mergeOverlapText(
        "She counted the boats on the pier.",
        "counted the boats on the pier, and then she left",
      ),
    ).toBe("She counted the boats on the pier. and then she left");
  });
  it("does not swallow a single legitimate repeated word at a window seam", () => {
    expect(mergeOverlapText("She was very", "very tired after the climb")).toBe(
      "She was very very tired after the climb",
    );
  });
  it("still removes a real multi-word overlap", () => {
    expect(
      mergeOverlapText("we walked down to the harbor", "down to the harbor and sat"),
    ).toBe("we walked down to the harbor and sat");
  });
  it("keeps a deliberate two-word repeat across the seam when the overlap is only 1 word of 2", () => {
    expect(mergeOverlapText("He said no", "no I will not")).toBe(
      "He said no no I will not",
    );
  });
  it("tolerates one differing word inside a long overlap (recognizer jitter)", () => {
    expect(
      mergeOverlapText(
        "and the keeper whispered a name nobody remembered",
        "keeper whispered a name nobody remembers and then he left",
      ),
    ).toBe(
      "and the keeper whispered a name nobody remembered and then he left",
    );
  });
});
