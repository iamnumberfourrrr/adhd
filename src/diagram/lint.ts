/**
 * ADR 0003 for diagrams: colors come from the Theme, so Mermaid statements that set colors
 * (`style`, `classDef`, `linkStyle`, sequence `rect <color>` and `box <color>`, theme settings in
 * an init directive or front matter) are rejected before rendering.
 */

const COLOR_WORDS =
  "aqua|black|blue|fuchsia|gray|grey|green|lime|maroon|navy|olive|orange|purple|red|silver|teal|white|yellow|transparent|lightblue|lightgreen|lightgrey|lightgray|pink|gold|cyan|magenta";
const COLOR_VALUE = new RegExp(`#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\s*\\(|\\b(?:${COLOR_WORDS})\\b`, "i");
const COLOR_PROP = /(?:^|[\s,;])(?:fill|stroke|color|background(?:-color)?)\s*:/i;
const STYLE_STATEMENT = /^\s*(style|classDef|linkStyle)\b(.*)$/;
const SEQUENCE_BLOCK = /^\s*(rect|box)\s+(.*)$/;
const THEME_SETTING = /\b(?:theme|themeVariables|themeCSS|darkMode)\b\s*["']?\s*:/;
const FENCE = /^---\s*$/;
const MESSAGE = "colors come from the Theme, so diagrams cannot set them; remove it";

/** The first color-setting statement in Mermaid source, as an error message; else `undefined`. */
export function lintDiagram(source: string): string | undefined {
  const lines = source.split("\n");
  let inFrontMatter = FENCE.test(lines[0] ?? "");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const at = `diagram line ${i + 1}`;
    if (inFrontMatter) {
      if (i > 0 && FENCE.test(line)) inFrontMatter = false;
      else if (THEME_SETTING.test(line)) return `${at}: \`${line.trim()}\` sets a Mermaid theme; ${MESSAGE}`;
      continue;
    }
    if (line.trim().startsWith("%%{") && THEME_SETTING.test(line)) {
      return `${at}: an init directive that sets a Mermaid theme; ${MESSAGE}`;
    }
    const style = STYLE_STATEMENT.exec(line);
    if (style && (COLOR_PROP.test(style[2]!) || COLOR_VALUE.test(style[2]!))) {
      return `${at}: \`${style[1]}\` sets colors; ${MESSAGE}`;
    }
    const block = SEQUENCE_BLOCK.exec(line);
    if (block && COLOR_VALUE.test(block[2]!.split(/\s+/)[0]!)) {
      return `${at}: \`${block[1]}\` with a color; ${MESSAGE} (use \`${block[1] === "rect" ? "opt" : "box"}\` without a color to group)`;
    }
  }
  return undefined;
}
