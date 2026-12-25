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

// User-selected recommendations; these only affect highlighting.
export function isRecommendedEffort(model: string | null, effort: string | null): boolean {
  if (model === "gpt-6.1-terra") return effort === "low";
  if (model === "gpt-6.2-sol") return effort === "low" || effort === "medium" || effort === "high";
  if (model === "gpt-6.2-astra" || model === "gpt-6.3-astra") return effort === "high" || effort === "xhigh";
  return false;
}
