import { serveMcp } from "../../mcp.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Run an MCP server on stdio with the tools adhd_check, adhd_render, adhd_components and adhd_search.",
  usage: "adhd mcp   (started by an MCP client; speaks JSON-RPC on stdin/stdout)",
  async run(args) {
    if (args.length > 0) throw new UsageError(`unknown argument ${args[0]}`);
    await serveMcp();
    return 0;
  },
});
