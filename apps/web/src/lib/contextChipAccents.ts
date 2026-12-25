export const CONTEXT_CHIP_ACCENTS = {
  image: "oklch(0.62 0.052 237)",
  video: "oklch(0.62 0.052 48)",
  file: "oklch(0.62 0.052 237)",
  mention: "oklch(0.62 0.052 215)",
  terminal: "oklch(0.62 0.052 163)",
  element: "oklch(0.62 0.052 70)",
  "preview-annotation": "oklch(0.62 0.052 70)",
  "review-comment": "oklch(0.62 0.052 292)",
  "pull-request": "oklch(0.62 0.052 277)",
  "pr-open": "oklch(0.62 0.052 163)",
  "pr-draft": "oklch(0.62 0.02 259)",
  "pr-merged": "oklch(0.62 0.052 292)",
  "pr-closed": "oklch(0.62 0.052 16)",
  skill: "oklch(0.62 0.052 322)",
  model: "oklch(0.62 0.052 105)",
  thread: "oklch(0.62 0.052 190)",
  environment: "oklch(0.62 0.052 145)",
  citation: "oklch(0.62 0.039 249)",
  "doc-pdf": "oklch(0.62 0.052 24)",
  "doc-word": "oklch(0.62 0.052 248)",
  "doc-spreadsheet": "oklch(0.62 0.052 148)",
  "doc-slides": "oklch(0.62 0.052 56)",
  "doc-epub": "oklch(0.62 0.052 291)",
} as const;

export type ContextChipAccentKind = keyof typeof CONTEXT_CHIP_ACCENTS;

export function contextChipColorVariable(kind: ContextChipAccentKind): string {
  return `--context-chip-${kind}`;
}
