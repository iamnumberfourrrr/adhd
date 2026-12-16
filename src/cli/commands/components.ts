import { loadComponents } from "../../component.ts";
import { componentDetail, componentList, unknownComponent } from "../../describe.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "List Components, or show one Component's props and example.",
  usage: "adhd components [name]",
  async run(args) {
    if (args.length > 1) throw new UsageError("expected at most one Component name");
    const registry = await loadComponents();
    const name = args[0];
    if (name === undefined) {
      console.log(componentList(registry));
      return 0;
    }
    const detail = componentDetail(registry, name);
    if (detail === undefined) {
      console.error(unknownComponent(registry, name));
      return 1;
    }
    console.log(detail);
    return 0;
  },
});
