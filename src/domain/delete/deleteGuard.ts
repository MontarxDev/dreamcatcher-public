/** Gate destructive deletes when an entity is protected (lock delete). */

export function isDeleteLocked(protectedFlag: boolean | undefined | null): boolean {
  return protectedFlag === true;
}

export function assertCanDelete(
  protectedFlag: boolean | undefined | null,
  label = "This item",
): { ok: true } | { ok: false; reason: string } {
  if (isDeleteLocked(protectedFlag)) {
    return {
      ok: false,
      reason: `${label} is protected. Unprotect it before deleting.`,
    };
  }
  return { ok: true };
}
