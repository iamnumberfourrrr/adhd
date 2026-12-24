/**
 * `adhd mcp`: a Model Context Protocol server over stdio, so any MCP client can check, render, search and look up
 * Components without the skill or the CLI. Newline-delimited JSON-RPC 2.0 on stdin/stdout: `initialize`, `ping`,
 * `tools/list` and `tools/call`. Paths resolve against the server's working directory, and the config is read on
 * every call, so it follows edits to `.adhd.yaml`.
 */
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { buildDoc } from "./build/index.ts";
import { checkSource } from "./check.ts";
import type { Registry } from "./component.ts";
import { loadComponents } from "./registry.ts";
import { ConfigError, loadConfig } from "./config.ts";
import { componentDetail, componentList, unknownComponent } from "./describe.ts";
import { type Diagnostic, formatDiagnostic } from "./diagnostics.ts";
import { prepareDoc } from "./doc/render.ts";
import { PACKAGE_ROOT } from "./paths.ts";
import { formatHits, searchDocs } from "./search.ts";
import { ThemeError } from "./theme/compile.ts";

/** Protocol revisions this server speaks; a client asking for another gets the newest. */
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

interface ToolResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

interface Tool {
  description: string;
  inputSchema: Record<string, unknown>;
  call(args: Record<string, unknown>, registry: Registry): Promise<ToolResult>;
}

/** A failed call the agent can act on, returned as an `isError` result rather than a protocol error. */
class ToolError extends Error {}

const text = (value: string, isError = false): ToolResult => ({ content: [{ type: "text", text: value }], ...(isError ? { isError } : {}) });

const SOURCE_OR_PATH = {
  source: { type: "string", description: "Markdown source of a Doc. Relative links and images are not resolved; give `path` for Docs that link to others." },
  path: { type: "string", description: "Path to a Doc (.md), relative to the server's working directory." },
};

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new ToolError(`"${key}" must be a string`);
  return value;
}

/** The Doc a call names: exactly one of `source` or `path`. */
function docInput(args: Record<string, unknown>): { source: string; path?: string } {
  const source = optionalString(args, "source");
  const path = optionalString(args, "path");
  if ((source === undefined) === (path === undefined)) throw new ToolError('give exactly one of "source" or "path"');
  if (source !== undefined) return { source };
  const file = resolve(path!);
  if (!existsSync(file) || !statSync(file).isFile()) throw new ToolError(`no such file: ${path}`);
  return { source: readFileSync(file, "utf8"), path: file };
}

const shown = (path: string) => {
  const rel = relative(process.cwd(), path);
  return rel === "" || rel.startsWith("..") ? path : rel;
};

function diagnosticsText(file: string, diagnostics: Diagnostic[]): string {
  const errors = diagnostics.filter((d) => d.severity === "error").length;
  const summary = `${errors} error(s), ${diagnostics.length - errors} warning(s)`;
  return [...diagnostics.map((d) => formatDiagnostic(file, d)), summary].join("\n");
}

const TOOLS: Record<string, Tool> = {
  adhd_check: {
    description:
      "Check an adhd Doc (Markdown + <x-*> Components) exactly as `adhd check` does: unknown Components, bad props, styling in raw HTML, invalid Status, broken links. Returns one `file:line:col: severity: message [code]` line per problem and a summary.",
    inputSchema: { type: "object", properties: SOURCE_OR_PATH, additionalProperties: false },
    async call(args, registry) {
      const { source, path } = docInput(args);
      const { diagrams } = loadConfig(process.cwd());
      await prepareDoc(source, { registry, docPath: path, diagrams });
      const { diagnostics } = checkSource(source, { registry, docPath: path, diagrams });
      return text(diagnosticsText(path ? shown(path) : "source", diagnostics));
    },
  },
  adhd_render: {
    description:
      "Build an adhd Doc into one self-contained .html file (Theme, fonts and images inlined), as `adhd build <doc.md>` does. Returns the path of the written file, or the check errors that stopped the build.",
    inputSchema: {
      type: "object",
      properties: {
        ...SOURCE_OR_PATH,
        out: {
          type: "string",
          description: "Output .html path. Default: build.out/<name>.html for a path, a new temporary folder for source.",
        },
      },
      additionalProperties: false,
    },
    async call(args, registry) {
      const { source, path } = docInput(args);
      const config = loadConfig(process.cwd());
      const outArg = optionalString(args, "out");
      let file = path;
      let out = outArg === undefined ? undefined : resolve(outArg);
      if (file === undefined) {
        const dir = mkdtempSync(join(tmpdir(), "adhd-mcp-"));
        file = join(dir, "doc.md");
        writeFileSync(file, source);
        out ??= join(dir, "doc.html");
      }
      out ??= join(config.build.out, `${basename(file).replace(/\.md$/i, "")}.html`);
      const result = await buildDoc(file, out, config, registry);
      if (!result.ok) {
        const lines = result.problems.map((p) => diagnosticsText(path ? shown(p.file) : "source", p.diagnostics));
        return text(`Nothing written; fix these and render again.\n${lines.join("\n")}`, true);
      }
      return text(out);
    },
  },
  adhd_components: {
    description:
      "List adhd's Components with when to use each, or, given a name, show that Component's children, props and a working example (the text of `adhd components [name]`).",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "A Component name, e.g. callout or x-callout. Omit to list all." } },
      additionalProperties: false,
    },
    async call(args, registry) {
      const name = optionalString(args, "name");
      if (name === undefined) return text(componentList(registry));
      const detail = componentDetail(registry, name);
      return detail === undefined ? text(unknownComponent(registry, name), true) : text(detail);
    },
  },
  adhd_search: {
    description:
      "Search the Docs of every Collection (titles, headings, text) before writing, to find which Doc already covers a question. Every word must match. Returns `path#anchor`, the title and heading, and a snippet per match.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for." },
        collection: { type: "string", description: "Search only this Collection (e.g. project or scratch)." },
        limit: { type: "integer", minimum: 1, description: "Most matches returned. Default 10." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    async call(args, registry) {
      const query = optionalString(args, "query")?.trim();
      if (!query) throw new ToolError('"query" is required');
      const name = optionalString(args, "collection");
      const limit = args.limit ?? 10;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) throw new ToolError('"limit" must be a positive integer');
      const all = loadConfig(process.cwd()).collections;
      const collections = name === undefined ? all : all.filter((c) => c.name === name);
      if (collections.length === 0) throw new ToolError(`no Collection "${name}" (${all.map((c) => c.name).join(", ")})`);
      const hits = searchDocs(collections, registry, query, limit);
      return text(hits.length === 0 ? `No Doc matches "${query}".` : formatHits(hits, process.cwd()));
    },
  },
};

interface Request {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: Record<string, unknown>;
}

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

async function handle(req: Request, registry: Registry): Promise<unknown> {
  switch (req.method) {
    case "initialize": {
      const asked = req.params?.protocolVersion;
      const version = typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
      const { version: serverVersion } = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as { version: string };
      return { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: "adhd", version: serverVersion } };
    }
    case "ping":
      return {};
    case "tools/list":
      return { tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema })) };
    case "tools/call": {
      const name = req.params?.name;
      const tool = typeof name === "string" ? TOOLS[name] : undefined;
      if (!tool) throw new RpcError(-32602, `Unknown tool: ${String(name)}`);
      const args = req.params?.arguments ?? {};
      if (typeof args !== "object" || args === null || Array.isArray(args)) throw new RpcError(-32602, "arguments must be an object");
      try {
        return await tool.call(args as Record<string, unknown>, registry);
      } catch (err) {
        // Like the CLI: a bad config or Theme is the caller's to fix, not a server fault.
        if (err instanceof ToolError || err instanceof ConfigError || err instanceof ThemeError) return text(err.message, true);
        throw err;
      }
    }
    default:
      throw new RpcError(-32601, `Method not found: ${String(req.method)}`);
  }
}

/** Serve MCP on stdin/stdout until stdin closes. Everything else the process prints goes to stderr. */
export async function serveMcp(): Promise<void> {
  // stdout carries only JSON-RPC: anything a dependency logs would corrupt the stream.
  console.log = console.info = console.warn = console.debug = console.error;
  const registry = await loadComponents();
  const send = (message: unknown) => process.stdout.write(`${JSON.stringify(message)}\n`);
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY })) {
    if (line.trim() === "") continue;
    let req: Request;
    try {
      req = JSON.parse(line) as Request;
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      continue;
    }
    const id = req.id;
    // A notification (no id), e.g. notifications/initialized, gets no reply.
    if (id === undefined) continue;
    if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
      send({ jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request" } });
      continue;
    }
    try {
      send({ jsonrpc: "2.0", id, result: await handle(req, registry) });
    } catch (err) {
      const code = err instanceof RpcError ? err.code : -32603;
      send({ jsonrpc: "2.0", id, error: { code, message: err instanceof Error ? err.message : String(err) } });
    }
  }
}
