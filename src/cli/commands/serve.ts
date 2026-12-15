import { parseArgs } from "node:util";
import { startServer } from "../../serve.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Serve every Collection with live reload; the index at / lists all Docs.",
  usage: "adhd serve [--port <n>]   (default: serve.port from config, 4321; 0 picks a free port)",
  async run(args) {
    const { values } = parseArgs({ args, options: { port: { type: "string" } }, strict: true });
    let port: number | undefined;
    if (values.port !== undefined) {
      port = Number(values.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError(`invalid port "${values.port}"`);
    }
    const server = await startServer({ cwd: process.cwd(), port, log: (l) => console.error(l) });
    console.log(`adhd serve: ${server.url}`);
    await new Promise<void>((done) => {
      const stop = () => {
        server.stop();
        done();
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    });
    return 0;
  },
});
