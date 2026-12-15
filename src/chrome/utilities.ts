/**
 * The documented Token-backed utility classes. Raw HTML in a Doc may use these classes and no others
 * (`adhd check` enforces it); `utilities.css` implements exactly this list.
 */
export const UTILITIES = {
  "u-muted": "Secondary text color.",
  "u-small": "Smaller text.",
  "u-mono": "Monospace font.",
  "u-stack": "Vertical stack with even spacing between children.",
  "u-row": "Horizontal row that wraps, with even gaps; children keep their width.",
  "u-grid-2": "Two equal columns (one column on narrow screens).",
  "u-grid-3": "Three equal columns (one column on narrow screens).",
  "u-box": "Bordered surface box with padding.",
  "u-center": "Center text.",
} as const;

export type UtilityClass = keyof typeof UTILITIES;
