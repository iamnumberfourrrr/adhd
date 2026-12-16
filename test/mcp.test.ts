import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { tempDir } from "./helpers.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");

/** Run `adhd mcp` in `cwd`, send the messages on stdin, and return each reply by id. */
async function session(cwd: string, messages: unknown[]): Promise<Map<unknown, { result?: any; error?: { code: number; message: string } }>> {
  const proc = Bun.spawn(["bun", MAIN, "mcp"], {
    cwd,
    env: { ...process.env, ADHD_HOME: join(cwd, "home") },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  proc.stdin.write(messages.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).join("\n") + "\n");
  proc.stdin.end();
  const out = await new Response(proc.stdout).text();
  expect(await proc.exited).toBe(0);
  const lines = out.trim().split("\n").map((l) => JSON.parse(l));
  for (const l of lines) expect(l.jsonrpc).toBe("2.0");
  return new Map(lines.map((l) => [l.id, l]));
}

const call = (id: number, name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

test("adhd mcp initializes, lists its tools and answers each one over stdio", async () => {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "auth.md"), "# Sessions\n\n## Key rotation\n\nRotating the signing key logs everyone out.\n");
  const out = join(root, "out.html");
  const replies = await session(root, [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    call(3, "adhd_check", { source: "# Hi\n\n<x-sparkle>shiny</x-sparkle>\n" }),
    call(4, "adhd_check", { path: "docs/auth.md" }),
    call(5, "adhd_render", { path: "docs/auth.md", out }),
    call(6, "adhd_render", { source: "<div style=\"color: red\">x</div>\n" }),
    call(7, "adhd_components", { name: "x-badge" }),
    call(8, "adhd_components", {}),
    call(9, "adhd_search", { query: "signing key" }),
    call(10, "adhd_check", {}),
    call(11, "nope", {}),
    { jsonrpc: "2.0", id: 12, method: "resources/list" },
    "not json",
  ]);
  // Notifications get no reply; the parse error replies with id null.
  expect([...replies.keys()].sort()).toEqual([1, 10, 11, 12, 2, 3, 4, 5, 6, 7, 8, 9, null].sort());

  expect(replies.get(1)!.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "adhd" } });
  expect(replies.get(2)!.result.tools.map((t: { name: string }) => t.name).sort()).toEqual(["adhd_check", "adhd_components", "adhd_render", "adhd_search"]);

  const text = (id: number) => replies.get(id)!.result.content[0].text as string;
  expect(text(3)).toBe("source:3:1: error: Unknown component <x-sparkle>; run `adhd components` for the list [unknown-component]\n1 error(s), 0 warning(s)");
  expect(text(4)).toBe("0 error(s), 0 warning(s)");

  expect(text(5)).toBe(out);
  expect(readFileSync(out, "utf8")).toContain("Key rotation");
  expect(replies.get(6)!.result.isError).toBe(true);
  expect(text(6)).toContain("[style-attribute]");

  const cli = Bun.spawnSync(["bun", MAIN, "components", "badge"], { stdout: "pipe" }).stdout.toString();
  expect(text(7)).toBe(cli.trimEnd());
  expect(text(8)).toContain("Details: adhd components <name>");

  expect(text(9).split("\n").slice(0, 2)).toEqual(["docs/auth.md#key-rotation  (project)", "  Sessions > Key rotation"]);

  expect(replies.get(10)!.result).toEqual({ content: [{ type: "text", text: 'give exactly one of "source" or "path"' }], isError: true });
  expect(replies.get(11)!.error!.code).toBe(-32602);
  expect(replies.get(12)!.error!.code).toBe(-32601);
  expect(replies.get(null)!.error!.code).toBe(-32700);
});

test("adhd_render from source writes into a fresh temporary folder", async () => {
  const root = tempDir();
  const replies = await session(root, [call(1, "adhd_render", { source: "# Hello\n\n<x-tldr>\nIt renders.\n</x-tldr>\n" })]);
  const file = replies.get(1)!.result.content[0].text as string;
  expect(file.endsWith("doc.html")).toBe(true);
  expect(existsSync(file)).toBe(true);
  expect(readFileSync(file, "utf8")).toContain("It renders.");
});
