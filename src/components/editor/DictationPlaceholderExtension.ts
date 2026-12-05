import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type DictationPlaceholderState = {
  active: boolean;
  from: number;
  to: number;
  mode: "recording" | "paused" | "transcribing";
  provisionalText: string;
};

const key = new PluginKey<DictationPlaceholderState>("dcDictationPlaceholder");

const defaultState: DictationPlaceholderState = {
  active: false,
  from: 1,
  to: 1,
  mode: "recording",
  provisionalText: "",
};

function buildWidget(
  mode: DictationPlaceholderState["mode"],
  provisionalText: string,
): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "dc-dictation-placeholder";
  wrap.setAttribute("contenteditable", "false");
  wrap.setAttribute("data-dictation", mode);

  if (provisionalText.trim()) {
    const ghost = document.createElement("span");
    ghost.className = "dc-dictation-provisional";
    ghost.textContent = provisionalText.trim() + " ";
    wrap.appendChild(ghost);
  } else {
    const bars = document.createElement("span");
    bars.className =
      mode === "paused"
        ? "dc-dictation-bars dc-dictation-bars-paused"
        : "dc-dictation-bars";
    for (let i = 0; i < 3; i++) {
      const bar = document.createElement("span");
      bar.className = "dc-dictation-bar";
      bars.appendChild(bar);
    }
    wrap.appendChild(bars);
  }
  return wrap;
}

export const DictationPlaceholderExtension = Extension.create({
  name: "dictationPlaceholder",

  addCommands() {
    return {
      setDictationPlaceholder:
        (state: Partial<DictationPlaceholderState>) =>
        ({ tr, dispatch, state: editorState }) => {
          const prev = key.getState(editorState) ?? defaultState;
          const next = { ...prev, ...state };
          if (dispatch) {
            dispatch(tr.setMeta(key, next));
          }
          return true;
        },
      clearDictationPlaceholder:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            dispatch(tr.setMeta(key, { ...defaultState, active: false }));
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<DictationPlaceholderState>({
        key,
        state: {
          init: () => ({ ...defaultState }),
          apply(tr, value) {
            const meta = tr.getMeta(key) as
              | DictationPlaceholderState
              | undefined;
            return meta !== undefined ? meta : value;
          },
        },
        props: {
          decorations(state) {
            const st = key.getState(state);
            if (!st?.active) return DecorationSet.empty;
            const size = state.doc.content.size;
            const pos = Math.max(0, Math.min(st.from, Math.max(0, size)));
            const widget = Decoration.widget(
              pos,
              () => buildWidget(st.mode, st.provisionalText),
              { side: -1 },
            );
            return DecorationSet.create(state.doc, [widget]);
          },
        },
      }),
    ];
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    dictationPlaceholder: {
      setDictationPlaceholder: (
        state: Partial<DictationPlaceholderState>,
      ) => ReturnType;
      clearDictationPlaceholder: () => ReturnType;
    };
  }
}
