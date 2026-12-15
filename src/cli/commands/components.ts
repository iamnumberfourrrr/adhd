import { loadComponents } from "../../component.ts";
import { describeProps } from "../../describe.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "List Components, or show one Component's props and example.",
  usage: "adhd components [name]",
  async run(args) {
    if (args.length > 1) throw new UsageError("expected at most one Component name");
    const registry = await loadComponents();
    const name = args[0]?.replace(/^x-/, "");
    if (name === undefined) {
      const width = Math.max(...[...registry.keys()].map((n) => n.length));
      for (const { def } of registry.values()) console.log(`${def.name.padEnd(width)}  ${def.useWhen}`);
      console.log("\nDetails: adhd components <name>");
      return 0;
    }
    const comp = registry.get(name);
    if (!comp) {
      console.error(`Unknown component "${name}". Available: ${[...registry.keys()].join(", ")}`);
      return 1;
    }
    const { def } = comp;
    const props = describeProps(def.props);
    const lines = [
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
    ];
    console.log(lines.join("\n"));
    return 0;
  },
});
