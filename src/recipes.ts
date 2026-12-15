import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { formatZodIssues } from "./config.ts";
import { RECIPES_DIR } from "./paths.ts";

export const RecipeMeta = z
  .object({
    /** The Recipe's name. Not `title`: that key would become the title of every Doc copied from the Recipe. */
    recipe: z.string().min(1),
    useFor: z.string().min(1),
    components: z.array(z.string().min(1)).min(1),
  })
  .strict();

export interface Recipe extends z.infer<typeof RecipeMeta> {
  /** File name without `.md`. */
  name: string;
  path: string;
  /** The skeleton Doc (everything after the frontmatter). */
  body: string;
}

const FRONTMATTER = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;

/** Discover Recipes: every `<dir>/<name>.md` with `recipe`, `useFor` and `components` frontmatter. */
export function loadRecipes(dir: string = RECIPES_DIR): Recipe[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((file) => {
      const path = join(dir, file);
      const source = readFileSync(path, "utf8").replace(/\r\n?/g, "\n");
      const fm = FRONTMATTER.exec(source);
      if (!fm) throw new Error(`${path}: a Recipe needs frontmatter with recipe, useFor and components`);
      const parsed = RecipeMeta.safeParse(parseYaml(fm[1]!));
      if (!parsed.success) throw new Error(`${path}: ${formatZodIssues(parsed.error)}`);
      return { ...parsed.data, name: basename(file, ".md"), path, body: source.slice(fm[0].length) };
    });
}
