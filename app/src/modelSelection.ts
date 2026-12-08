// Empty storage value explicitly means "use the server default". Missing
// storage means a fresh installation, which uses the GUI's initial preset.
export function restoredModel(stored: string | null, initialModel: string): string | null {
  return stored === null ? initialModel : stored.trim() || null;
}

export function restoredModelLabel(storedModel: string | null, storedLabel: string | null, initialModel: string, initialLabel: string): string | null {
  const model = restoredModel(storedModel, initialModel);
  if (!model) return null;
  return storedLabel || (storedModel === null ? initialLabel : model);
}

export function supportsEffort(effort: string | null, supported: readonly string[] | undefined): boolean {
  return effort === null || supported === undefined || supported.includes(effort);
}
