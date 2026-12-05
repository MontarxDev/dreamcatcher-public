import { describe, expect, it } from "vitest";
import { backupTextFromFile } from "@/domain/backup/client";
import { zipStore } from "@/domain/export/zip";

describe("backupTextFromFile", () => {
  it("reads backup.json from a zip and plain text from an older dcbackup", async () => {
    const json = '{"format":"dreamcatcher-backup","projectName":"Novel"}';
    const zip = zipStore([
      { name: "backup.json", data: new TextEncoder().encode(json) },
    ]);
    const zipped = new File([zip], "DreamCatcher-backup-2026-10-19.zip", {
      type: "application/zip",
    });
    expect(await backupTextFromFile(zipped)).toBe(json);

    const legacy = new File([json], "100.abc.dcbackup", { type: "application/json" });
    expect(await backupTextFromFile(legacy)).toBe(json);
  });
});