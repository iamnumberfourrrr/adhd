/** Settings a Doc's frontmatter shares with the config files. */
import { z } from "zod";

export const ChromeInput = z
  .object({
    header: z.boolean().optional(),
    toc: z
      .union([
        z.boolean(),
        z.object({ enabled: z.boolean().optional(), minHeadings: z.number().int().min(0).optional() }).strict(),
      ])
      .optional(),
    toggles: z.boolean().optional(),
    /** `measure` keeps text at the Theme's reading width with wide content beside it; `wide` gives text the full width. */
    textWidth: z.enum(["measure", "wide"]).optional(),
    /** The Mode a Page opens in: `auto` follows the reader's system; a reader's own toggle choice still wins. */
    mode: z.enum(["auto", "light", "dark"]).optional(),
    /** A small "Made with adhd" footer on built pages (`adhd build`; never in `serve`). */
    credit: z.boolean().optional(),
    /** Themes a single-file build (`adhd build <doc.md>`) offers in a Theme menu; empty (the default) shows none. */
    themes: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type ChromeInput = z.infer<typeof ChromeInput>;

export const DiagramsSetting = z.enum(["sketch", "mermaid"]);
