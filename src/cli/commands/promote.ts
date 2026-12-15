import { relative } from "node:path";
import { loadComponents } from "../../component.ts";
import { loadConfig } from "../../config.ts";
import { formatDiagnostic } from "../../diagnostics.ts";
import {
  applyPromote,
  brokenDocLinks,
  findCollection,
  LifecycleError,
  planPromote,
  resolveDoc,
} from "../../lifecycle.ts";
import { defineCommand, UsageError } from "../command.ts";

function shown(path: string): string {
  const rel = relative(process.cwd(), path);
  return rel === "" || rel.startsWith("..") ? path : rel;
}

export default defineCommand({
  summary: "Move a Doc (a path, or a name in the scratch Collection) into another Collection, default project.",
  usage: "adhd promote <doc> [collection]",
  async run(args) {
    const flag = args.find((a) => a.startsWith("-"));
    if (flag) throw new UsageError(`unknown option ${flag}`);
    if (args.length < 1 || args.length > 2) throw new UsageError("expected <doc> and an optional [collection]");
    const cwd = process.cwd();
    const config = loadConfig(cwd);
    try {
      const target = findCollection(config, args[1] ?? "project");
      const from = resolveDoc(args[0]!, config, cwd);
      const plan = planPromote(from, target, config);
      const registry = await loadComponents();
      const brokenBefore = new Set(brokenDocLinks(from, registry).map((d) => d.message));
      applyPromote(plan, config);
      for (const a of plan.assets) {
        console.error(`${a.mode === "move" ? "moved" : "copied (still used by other Docs)"} asset ${shown(a.from)} -> ${shown(a.to)}`);
      }
      const nowBroken = brokenDocLinks(plan.to, registry).filter((d) => !brokenBefore.has(d.message));
      for (const d of nowBroken) console.error(formatDiagnostic(shown(plan.to), d));
      if (nowBroken.length > 0) {
        console.error(`${nowBroken.length} relative .md link(s) broke in the move; promote those Docs too or fix the links`);
      }
      console.log(shown(plan.to));
      return 0;
    } catch (err) {
      if (!(err instanceof LifecycleError)) throw err;
      console.error(`adhd promote: ${err.message}`);
      return 1;
    }
  },
});
