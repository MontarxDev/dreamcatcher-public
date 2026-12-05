import { setBeatRunner } from "@/components/editor/BeatNote";
import { runWrite } from "@/domain/tools/runWrite";
import { toast } from "@/stores/toastStore";

export function beatInstruction(beat: string): string {
  return (
    `Write just this moment of the scene, in the story's voice, then stop:\n${beat.trim()}\n` +
    "Do not jump ahead past this beat or summarize it."
  );
}

/** Wire /beat in the editor to Write (Guided). Cards land in History as usual. */
export function installBeatRunner(run: typeof runWrite = runWrite): () => void {
  setBeatRunner((_editor, text) => {
    void run({ mode: "guided", instruction: beatInstruction(text) }).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : "Write failed";
      toast(msg, "error");
    });
  });
  return () => setBeatRunner(null);
}
