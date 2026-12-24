/** Discovers the Components on disk. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ComponentDefinition, Registry } from "./component.ts";
import { COMPONENTS_DIR } from "./paths.ts";

const cache = new Map<string, Promise<Registry>>();

/** Discover Components: every `<dir>/<name>/index.ts` default-exporting a `defineComponent(...)`. */
export function loadComponents(dir: string = COMPONENTS_DIR): Promise<Registry> {
  let pending = cache.get(dir);
  if (!pending) {
    pending = discover(dir);
    cache.set(dir, pending);
  }
  return pending;
}

let reloads = 0;

/**
 * Discover the Components in `dir` again, re-importing every `index.ts` so edits take effect (modules those import
 * stay cached), and make the result what `loadComponents(dir)` returns. Rejects, keeping the previous registry, when
 * a Component is invalid.
 */
export async function reloadComponents(dir: string = COMPONENTS_DIR): Promise<Registry> {
  const registry = await discover(dir, `?v=${++reloads}`);
  cache.set(dir, Promise.resolve(registry));
  return registry;
}

async function discover(dir: string, query = ""): Promise<Registry> {
  const registry: Registry = new Map();
  const names = readdirSync(dir)
    .filter((n) => statSync(join(dir, n)).isDirectory() && existsSync(join(dir, n, "index.ts")))
    .sort();
  for (const name of names) {
    const folder = join(dir, name);
    // Discovery by folder: the module set is only known at runtime, so a static import cannot work.
    const mod = (await import(join(folder, "index.ts") + query)) as { default?: ComponentDefinition };
    const def = mod.default;
    if (!def || typeof def.render !== "function") {
      throw new Error(`${folder}/index.ts must default-export defineComponent(...)`);
    }
    if (def.name !== name) throw new Error(`${folder}: component name "${def.name}" must equal its folder name`);
    const stylePath = join(folder, "style.css");
    const clientPath = join(folder, "client.js");
    const client = existsSync(clientPath) ? readFileSync(clientPath, "utf8") : undefined;
    if (def.interactive !== (client !== undefined)) {
      throw new Error(`${folder}: interactive must be true exactly when client.js exists`);
    }
    const style = existsSync(stylePath) ? readFileSync(stylePath, "utf8") : "";
    registry.set(name, {
      def,
      style: def.wide ? `${style}\n${wideRule(name)}` : style,
      client,
      dir: folder,
    });
  }
  return registry;
}

/**
 * Lets a top-level wide Component bleed past the prose column. The Page layout sets `--adhd-bleed-start/end` to the
 * free space beside the measure (0 where there is none), so this one rule works at every width.
 */
function wideRule(name: string): string {
  return `.adhd-doc > .x-${name} { margin-left: calc(-1 * var(--adhd-bleed-start, 0px)); margin-right: calc(-1 * var(--adhd-bleed-end, 0px)); max-width: none; }`;
}
