import { Node, mergeAttributes } from "@tiptap/core";
import { isSafeImageSrc } from "@/domain/security/urlAllowlist";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    image: {
      setImage: (options: {
        src: string;
        alt?: string;
        title?: string;
      }) => ReturnType;
    };
  }
}

/** Minimal image node — avoids extra npm package when registry is flaky. */
export const DreamcatcherImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: {
        default: null,
        // Drop remote/file/javascript src on parse (malicious .docx / project .zip).
        parseHTML: (element) => {
          const src = element.getAttribute("src");
          return src && isSafeImageSrc(src) ? src : null;
        },
      },
      alt: { default: null },
      title: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "img[src]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const src = HTMLAttributes.src;
    if (src && !isSafeImageSrc(String(src))) {
      return ["span", { class: "dc-blocked-image" }, "[blocked image]"];
    }
    return ["img", mergeAttributes(HTMLAttributes)];
  },

  addCommands() {
    return {
      setImage:
        (options) =>
        ({ commands }) => {
          if (!isSafeImageSrc(options.src)) return false;
          return commands.insertContent({
            type: this.name,
            attrs: options,
          });
        },
    };
  },
});
