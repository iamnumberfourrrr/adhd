/**
 * The semantic Token contract. Components may read only these (as `var(--<name>)`);
 * every Theme must resolve every one of them, after `extends`, for both Modes where moded.
 */

/** Tokens with a separate value per Mode (light / dark). */
export const MODED_TOKENS = [
  "color-bg",
  "color-surface",
  "color-surface-raised",
  "color-surface-sunken",
  "color-border",
  "color-border-strong",
  "color-text",
  "color-heading",
  "color-text-muted",
  "color-text-subtle",
  "color-accent",
  "color-accent-fg",
  "color-accent-soft",
  "color-link",
  "status-info",
  "status-info-soft",
  "status-success",
  "status-success-soft",
  "status-warning",
  "status-warning-soft",
  "status-danger",
  "status-danger-soft",
  "syntax-keyword",
  "syntax-string",
  "syntax-number",
  "syntax-comment",
  "syntax-function",
  "syntax-type",
  "syntax-variable",
  "syntax-constant",
  "syntax-operator",
  "syntax-punctuation",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "chart-6",
  "shadow-sm",
  "shadow-md",
] as const;

/** Tokens shared by both Modes. */
export const SHARED_TOKENS = [
  "font-body",
  "font-heading",
  "font-mono",
  "font-weight-body",
  "font-weight-heading",
  "line-height-body",
  "line-height-heading",
  "text-xs",
  "text-sm",
  "text-base",
  "text-lg",
  "text-xl",
  "text-2xl",
  "text-3xl",
  "space-1",
  "space-2",
  "space-3",
  "space-4",
  "space-5",
  "space-6",
  "space-8",
  "radius-sm",
  "radius-md",
  "radius-lg",
  "border-width",
  "measure",
] as const;

export type ModedToken = (typeof MODED_TOKENS)[number];
export type SharedToken = (typeof SHARED_TOKENS)[number];
export type SemanticToken = ModedToken | SharedToken;
