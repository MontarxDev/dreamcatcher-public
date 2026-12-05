import {
  newId,
  type StoryBibleData,
} from "@/domain/bible/types";
import type { BrainstormCategoryId } from "@/stores/sparkSettings";
import { useBibleStore } from "@/stores/bibleStore";

function firstLine(text: string): string {
  return text.split(/\n/)[0]?.trim().replace(/^[-*•]\s*/, "") || text.trim();
}

function titleFromIdea(text: string, max = 48): string {
  const line = firstLine(text);
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

export type AddBrainstormResult = {
  data: StoryBibleData;
  note: string;
};

/** Pure Story Bible update from a Brainstorm idea (testable). */
export function applyBrainstormIdeaToBible(
  dataIn: StoryBibleData,
  content: string,
  category?: string | null,
): AddBrainstormResult {
  const data: StoryBibleData = structuredClone(dataIn);
  const cat = (category ?? "something-else") as BrainstormCategoryId;
  const title = titleFromIdea(content);
  let note = "Added to Story Bible";

  switch (cat) {
    case "characters":
    case "names": {
      data.characters.push({
        id: newId("char"),
        name: title,
        aliases: [],
        role: "Other",
        species: "",
        humanoidForm: false,
        personality: content,
        appearance: "",
        relationshipLinks: [],
        alwaysInclude: false,
        protected: false,
        portraitImageIds: [],
      });
      note = `Character “${title}” added`;
      break;
    }
    case "places": {
      data.world.locations.push({
        id: newId("loc"),
        name: title,
        notes: content,
      });
      note = `Place “${title}” added`;
      break;
    }
    case "plot-points": {
      data.plot.beats.push({
        id: newId("beat"),
        title,
        summary: content.slice(0, 200),
      });
      const syn = data.plot.synopsis.trim();
      data.plot.synopsis = syn ? `${syn}\n\n${content}` : content;
      note = `Plot beat “${title}” added`;
      break;
    }
    case "world-building": {
      const magic = data.world.magicRules.trim();
      data.world.magicRules = magic ? `${magic}\n\n${content}` : content;
      note = "World building note added";
      break;
    }
    case "dialogue":
    case "objects":
    case "descriptions":
    case "something-else":
    default: {
      const kd = data.keyDetails.trim();
      data.keyDetails = kd
        ? `${kd}\n\n[${cat}] ${content}`
        : `[${cat}] ${content}`;
      note = "Saved to Key Details";
      break;
    }
  }

  return { data, note };
}

/**
 * Route a Brainstorm idea into the Story Bible by category.
 */
export function addBrainstormIdeaToBible(
  content: string,
  category?: string | null,
): string {
  const bible = useBibleStore.getState();
  const { data, note } = applyBrainstormIdeaToBible(
    bible.data,
    content,
    category,
  );
  bible.setData(data);
  void bible.persist();
  return note;
}
