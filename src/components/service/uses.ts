import { z } from "zod";

export interface Use {
  name: string;
  label?: string;
}

const ENTRY = /^([^()]+?)\s*(?:\(([^()]*)\))?$/;

/** `uses="Payments (authorize card), Inventory"`: comma-separated names, each with an optional (label). */
export const usesProp = z.string().transform((s, ctx) => {
  const out: Use[] = [];
  for (const part of s.split(",")) {
    const m = ENTRY.exec(part.trim());
    if (!m) {
      ctx.addIssue({ code: "custom", message: `"${part.trim()}" is not a name with an optional (label), like "Payments (authorize card)"` });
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
