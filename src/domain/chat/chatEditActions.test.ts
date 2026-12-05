import { describe, expect, it } from "vitest";
import {
  describeChatEditAction,
  parseChatEditActions,
  proseForEditorInsert,
  stripChatEditActionsFence,
} from "@/domain/chat/chatEditActions";

describe("parseChatEditActions", () => {
  it("parses fenced json actions", () => {
    const text = `Sure — I'll add that.

\`\`\`json
{"actions":[{"type":"add_character","name":"Mira","role":"Mentor","note":"kind"}]}
\`\`\`
`;
    const actions = parseChatEditActions(text);
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      type: "add_character",
      name: "Mira",
      role: "Mentor",
    });
  });

  it("returns empty when no fence", () => {
    expect(parseChatEditActions("Just a normal reply.")).toEqual([]);
  });
});

describe("proseForEditorInsert", () => {
  it("strips json fences so protocol is not dumped into the manuscript", () => {
    const text = `Here is a line for your scene.

\`\`\`json
{"actions":[{"type":"add_character","name":"Mira"}]}
\`\`\`
`;
    const prose = proseForEditorInsert(text);
    expect(prose).toContain("Here is a line");
    expect(prose).not.toContain("```");
    expect(prose).not.toContain("add_character");
  });

  it("prefers insert_editor action text when present", () => {
    const text = `I'll insert this.

\`\`\`json
{"actions":[{"type":"insert_editor","text":"She opened the door."}]}
\`\`\`
`;
    expect(proseForEditorInsert(text)).toBe("She opened the door.");
  });

  it("stripChatEditActionsFence removes only fences", () => {
    expect(
      stripChatEditActionsFence("Hello\n\n```json\n{\"actions\":[]}\n```"),
    ).toBe("Hello");
  });
});

describe("describeChatEditAction", () => {
  it("describes set_style honestly as set/append", () => {
    expect(describeChatEditAction({ type: "set_style", value: "lyrical" })).toBe(
      "Set/append style sample",
    );
  });

  it("previews insert_editor text", () => {
    const desc = describeChatEditAction({
      type: "insert_editor",
      text: "She opened the door.",
    });
    expect(desc).toContain("Insert into editor");
    expect(desc).toContain("She opened the door.");
  });
});

