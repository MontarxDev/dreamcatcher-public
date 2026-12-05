/** Shared confirm for every restore-as-copy path, including a double-clicked file. */
export const RESTORE_COPY_CONFIRM = {
  title: "Restore as a new project?",
  description:
    "This creates a new project from the backup. The original project is left untouched.",
  confirmLabel: "Restore as copy",
  neutral: true as const,
};
