import { z } from "zod";

export interface Use {
  name: string;
  label?: string;
}

const ENTRY = /^([^()]+?)\s*(?:\(([^()]*)\))?$/;

/** Split on commas outside parentheses, so a label may contain commas. */
function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

/** `uses="Payments (authorize card, refund), Inventory"`: comma-separated names, each with an optional (label). */
export const usesProp = z.string().transform((s, ctx) => {
  const out: Use[] = [];
  for (const part of splitTopLevel(s)) {
    const m = ENTRY.exec(part);
    if (!m) {
      ctx.addIssue({ code: "custom", message: `"${part}" is not a name with an optional (label), like "Payments (authorize card)"` });
      return z.NEVER;
    }
    out.push({ name: m[1]!.trim(), label: m[2]?.trim() || undefined });
  }
  return out;
});

/** The id a service's box gets, so links can point at it. */
export function serviceId(name: string): string {
  return `x-service-${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`;
}
