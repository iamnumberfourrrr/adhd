import { parseArgs } from "node:util";
import { loadComponents } from "../../component.ts";
import { loadConfig } from "../../config.ts";
import { formatHits, searchDocs } from "../../search.ts";
import { defineCommand, UsageError } from "../command.ts";

export default defineCommand({
  summary: "Search the Docs of every Collection (titles, headings, text) for which Doc already covers a question.",
  usage: "adhd search <query...> [--collection <name>] [--limit <n>]   (every word must match; default limit 10)",
  async run(args) {
    const { values, positionals } = parseArgs({
      args,
      options: { collection: { type: "string" }, limit: { type: "string" } },
      allowPositionals: true,
      strict: true,
    });
    const query = positionals.join(" ").trim();
    if (query === "") throw new UsageError("give a query");
    const limit = values.limit === undefined ? 10 : Number(values.limit);
    if (!Number.isInteger(limit) || limit < 1) throw new UsageError(`invalid limit "${values.limit}"`);
    const config = loadConfig(process.cwd());
    const collections = values.collection === undefined ? config.collections : config.collections.filter((c) => c.name === values.collection);
    if (collections.length === 0) {
      throw new UsageError(`no Collection "${values.collection}" (${config.collections.map((c) => c.name).join(", ")})`);
    }
    const hits = searchDocs(collections, await loadComponents(), query, limit);
    console.log(hits.length === 0 ? `No Doc matches "${query}".` : formatHits(hits, process.cwd()));
    return 0;
  },
});
