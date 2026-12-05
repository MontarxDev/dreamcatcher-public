import {
  bucketizeWords,
  decodeSketch,
  encodeSketch,
} from "@/domain/bibleSync/idleSyncPersist";
import { changedWordCount, wordMultiset } from "@/domain/bibleSync/idleSyncGate";

/** Hashed word-bucket sketch of a part's text (irreversible; no words). */
export function partSketch(text: string): string {
  return encodeSketch(bucketizeWords(wordMultiset(text)));
}

/** Words changed since `sketch` was taken (null = no usable sketch). */
export function changedWordsSince(sketch: string | null, text: string): number | null {
  if (!sketch) return null;
  const before = decodeSketch(sketch);
  if (!before) return null;
  return changedWordCount(before, bucketizeWords(wordMultiset(text)));
}
