import type { z } from "zod";
import type { Registry } from "./component.ts";

export interface PropInfo {
  name: string;
  type: string;
  required: boolean;
  default?: unknown;
  description?: string;
}

/** A readable type for a zod schema (the subset Component props use). */
function typeOf(schema: z.ZodTypeAny): string {
  const def = schema._def as { typeName: string } & Record<string, unknown>;
  switch (def.typeName) {
    case "ZodString":
      return "string";
    case "ZodNumber":
      return "number";
    case "ZodBoolean":
      return "boolean (bare attribute = true)";
    case "ZodEnum":
      return (def.values as string[]).map((v) => JSON.stringify(v)).join(" | ");
    case "ZodLiteral":
      return JSON.stringify(def.value);
    case "ZodUnion":
      return (def.options as z.ZodTypeAny[]).map(typeOf).join(" | ");
    case "ZodOptional":
    case "ZodNullable":
      return typeOf(def.innerType as z.ZodTypeAny);
    case "ZodDefault":
      return typeOf(def.innerType as z.ZodTypeAny);
    case "ZodEffects":
      return typeOf(def.schema as z.ZodTypeAny);
    case "ZodPipeline":
      return typeOf(def.in as z.ZodTypeAny);
    default:
      return def.typeName.replace(/^Zod/, "").toLowerCase();
  }
}

export function describeProps(schema: z.AnyZodObject): PropInfo[] {
  return Object.entries(schema.shape as Record<string, z.ZodTypeAny>).map(([name, field]) => {
    const def = field._def as { typeName: string; defaultValue?: () => unknown };
    return {
      name,
      type: typeOf(field),
      required: !field.isOptional(),
      default: def.typeName === "ZodDefault" ? def.defaultValue!() : undefined,
      description: field.description,
    };
  });
}

/** `adhd components` with no name: each Component's name and `useWhen`, then how to see one. */
export function componentList(registry: Registry): string {
  const width = Math.max(...[...registry.keys()].map((n) => n.length));
  const lines = [...registry.values()].map(({ def }) => `${def.name.padEnd(width)}  ${def.useWhen}`);
  return `${lines.join("\n")}\n\nDetails: adhd components <name>`;
}

/** `adhd components <name>`: one Component's tag, children, props and example; undefined for an unknown name (`x-` is optional). */
export function componentDetail(registry: Registry, name: string): string | undefined {
  const comp = registry.get(name.replace(/^x-/, ""));
  if (!comp) return undefined;
  const { def } = comp;
  const props = describeProps(def.props);
  return [
    `<x-${def.name}>`,
    def.useWhen,
    "",
    `Children: ${def.children === "markdown" ? "Markdown (may contain other Components)" : "raw text, passed through as-is"}`,
    "",
    "Props:",
    ...(props.length === 0
      ? ["  (none)"]
      : props.map(
          (p) =>
            `  ${p.name}: ${p.type}${p.required ? " (required)" : ""}${p.default !== undefined ? ` (default ${JSON.stringify(p.default)})` : ""}${p.description ? ` - ${p.description}` : ""}`,
        )),
    "",
    "Example:",
    ...def.example.split("\n").map((l) => `  ${l}`),
  ].join("\n");
}

export const unknownComponent = (registry: Registry, name: string) =>
  `Unknown component "${name.replace(/^x-/, "")}". Available: ${[...registry.keys()].join(", ")}`;
