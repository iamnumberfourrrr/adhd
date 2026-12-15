import type { z } from "zod";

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
