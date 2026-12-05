/**
 * In-app "What's new" notes. One entry per app version, plain language.
 * `shouldShowWhatsNew` opens the dialog once when `APP_VERSION` changes.
 */
export type ChangelogItem = {
  title: string;
  body: string;
};

export type ChangelogEntry = {
  version: string;
  items: readonly ChangelogItem[];
};

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.3.1",
    items: [
      {
        title: "A prettier first-run tour",
        body: "The welcome tour has new illustrations, smooth slide transitions, and a small celebration at the end. It follows your theme, works with the keyboard, and stays still when reduced motion is on.",
      },
      {
        title: "Sturdier AI replies",
        body: "If an AI tool sends back slightly broken data, DreamCatcher now repairs it instead of failing the request.",
      },
    ],
  },
  {
    version: "0.3.0",
    items: [
      {
        title: "Manuscript export",
        body: "Export the chapters as .docx, .pdf, .md, .txt, or .epub from the command palette or Settings → Data. API keys are left out of the file.",
      },
      {
        title: "Encrypted library",
        body: "The manuscript database is encrypted on this computer when the system keyring can hold the key. If the keyring is unavailable, a plaintext library stays readable so you are not locked out.",
      },
      {
        title: "Live spell-check",
        body: "Misspellings get a red wavy underline as you type. English, French, Spanish, and German each use a word list already in the app. Right-click a word for suggestions, or add it to your dictionary.",
      },
      {
        title: "Scanned PDFs",
        body: "A PDF that is only a scan can be read with Tesseract in the manuscript language (English, French, Spanish, or German). If Tesseract cannot start, DreamCatcher says so instead of claiming it is missing. The page being read is shown, and Cancel stops before the next page.",
      },
      {
        title: "Window position",
        body: "The window opens where you left it. If that screen is unplugged, DreamCatcher puts the window back on a monitor that is still attached.",
      },
      {
        title: "Safer restore",
        body: "Restoring a backup creates a new copy and leaves the open project alone. A half-written or damaged backup is set aside instead of replacing your work.",
      },
      {
        title: "Backup files",
        body: "Back up now writes a .zip named DreamCatcher-backup-<date>.zip (projects, Story Bible, and pictures). Restore it from Settings → Backups. Older .dcbackup files still open there.",
      },
      {
        title: "Match My Style",
        body: "Match My Style holds a steadier sentence rhythm. Short and long sentences, and how much those lengths vary, stay closer to the samples you gave it.",
      },
      {
        title: "Update check",
        body: "Check for updates reads one public feed. Nothing is downloaded or installed. The check stays off until you turn it on in Settings → App.",
      },
      {
        title: "Debian package",
        body: "A .deb package installs a menu entry on Linux Mint and Ubuntu, beside the AppImage.",
      },
      {
        title: "Dedication",
        body: "Dedicated to my father, David Davis. The man of a thousand stories and endless dreams.",
      },
    ],
  },
  {
    version: "0.2.0",
    items: [
      {
        title: "Privacy",
        body: "Local mode keeps import and cleanup on this computer, even when a cloud key is saved. Chapter text is not sent to a cloud host unless you chose Cloud or Hybrid.",
      },
      {
        title: "Motion",
        body: "Dialogs, sidebars, and Home share one motion style, and they follow the system reduce-motion setting. The animated home background stays off unless you turn it on.",
      },
      {
        title: "Offline cleanup and .odt import",
        body: "Clean up manuscript runs with local AI stopped and no API key. It tidies spelling and dictation on this computer, and nothing changes until you accept it. OpenDocument (.odt) files import and split into chapters.",
      },
      {
        title: "Interface review",
        body: "Light themes stay distinct and readable. The manuscript can use Literata. Find, Replace, and New chapter have shortcuts, and the tutorial stays open when the command palette opens.",
      },
      {
        title: "Review pass",
        body: "When local AI is stopped, Write, Rewrite, and the other tools say why they are off. New project asks for a name before it creates anything.",
      },
    ],
  },
];

export function changelogFor(version: string): ChangelogEntry | undefined {
  return CHANGELOG.find((entry) => entry.version === version);
}
