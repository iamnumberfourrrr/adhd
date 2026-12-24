import { parseDocument } from "yaml";
import { z } from "zod";
import type { Diagnostic } from "../diagnostics.ts";
import { ChromeInput, DiagramsSetting } from "../settings.ts";

export const STATUSES = ["draft", "review", "stable", "outdated"] as const;
export type Status = (typeof STATUSES)[number];

export const DocMeta = z
  .object({
    title: z.string().min(1).optional(),
    status: z.enum(STATUSES).optional(),
    summary: z.string().optional(),
    theme: z.string().min(1).optional(),
    chrome: ChromeInput.optional(),
    diagrams: DiagramsSetting.optional(),
    /** Position in a built site's sidebar: lower comes first; Docs without one follow, by title. */
    order: z.number().optional(),
  })
  .passthrough();
export type DocMeta = z.infer<typeof DocMeta>;

export interface Frontmatter {
  meta: DocMeta;
  /** The source with the frontmatter blanked out, so line numbers stay the same. */
  body: string;
  diagnostics: Diagnostic[];
}

const OPEN = /^---[ \t]*\n/;
const CLOSE = /^(?:---|\.\.\.)[ \t]*$/m;

export function splitFrontmatter(source: string): Frontmatter {
  const src = source.replace(/\r\n?/g, "\n");
  const open = OPEN.exec(src);
  if (!open) return { meta: {}, body: src, diagnostics: [] };
  const rest = src.slice(open[0].length);
  const close = CLOSE.exec(rest);
  if (!close) {
    return {
      meta: {},
      body: src,
      diagnostics: [{ severity: "error", code: "frontmatter", message: "Frontmatter is not closed with ---", line: 1, col: 1 }],
    };
  }
  const yamlText = rest.slice(0, close.index);
  const fmEnd = open[0].length + close.index + close[0].length;
  const fmLines = src.slice(0, fmEnd).split("\n").length - 1;
  const body = "\n".repeat(fmLines) + src.slice(fmEnd);
  const diagnostics: Diagnostic[] = [];
  const doc = parseDocument(yamlText, { prettyErrors: true });
  if (doc.errors.length > 0) {
    for (const e of doc.errors) {
      const pos = e.linePos?.[0];
      diagnostics.push({
        severity: "error",
        code: "frontmatter",
        message: `Invalid frontmatter YAML: ${e.message.split("\n")[0]}`,
        line: (pos?.line ?? 1) + 1,
        col: pos?.col ?? 1,
      });
    }
    return { meta: {}, body, diagnostics };
  }
  const data: unknown = doc.toJS() ?? {};
  if (typeof data !== "object" || Array.isArray(data)) {
    diagnostics.push({ severity: "error", code: "frontmatter", message: "Frontmatter must be a YAML mapping", line: 2, col: 1 });
    return { meta: {}, body, diagnostics };
  }
  const parsed = DocMeta.safeParse(data);
  if (parsed.success) return { meta: parsed.data, body, diagnostics };
  const yamlLines = yamlText.split("\n");
  const valid: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "");
    delete valid[key];
    const idx = yamlLines.findIndex((l) => new RegExp(`^${key}\\s*:`).test(l));
    diagnostics.push({
      severity: "error",
      code: key === "status" ? "invalid-status" : "frontmatter",
      message:
        key === "status"
          ? `Invalid status; use one of ${STATUSES.join(", ")}`
          : `Invalid "${issue.path.join(".")}": ${issue.message}`,
      line: idx >= 0 ? idx + 2 : 1,
      col: 1,
    });
  }
  // Keep the keys that did validate so the Page still gets its title and the like.
  const fallback = DocMeta.safeParse(valid);
  return { meta: fallback.success ? fallback.data : {}, body, diagnostics };
}
