#!/usr/bin/env bun
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { ConfigError } from "../config.ts";
import { COMMANDS_DIR, PACKAGE_ROOT } from "../paths.ts";
import { ThemeError } from "../theme/compile.ts";
import { type Command, UsageError } from "./command.ts";

const names = readdirSync(COMMANDS_DIR)
  .filter((f) => f.endsWith(".ts"))
  .map((f) => basename(f, ".ts"))
  .sort();

async function load(name: string): Promise<Command> {
  // Commands are discovered by file name, so the module is only known at runtime.
  const mod = (await import(join(COMMANDS_DIR, `${name}.ts`))) as { default: Command };
  return mod.default;
}

async function help(): Promise<string> {
  const lines = await Promise.all(names.map(async (n) => `  ${n.padEnd(12)}${(await load(n)).summary}`));
  return `adhd (Agent Docs, Human Design): write Docs as Markdown + Components, rendered to themed Pages.\n\nUsage: adhd <command> [args]\n\nCommands:\n${lines.join("\n")}\n\nRun \`adhd <command> --help\` for details, \`adhd --version\` for the version.`;
}

async function main(argv: string[]): Promise<number> {
  const [name, ...rest] = argv;
  if (name === undefined || name === "help" || name === "--help" || name === "-h") {
    console.log(await help());
    return 0;
  }
  if (name === "--version" || name === "-v") {
    console.log((JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as { version: string }).version);
    return 0;
  }
  if (!names.includes(name)) {
    console.error(`adhd: unknown command "${name}"\n\n${await help()}`);
    return 2;
  }
  const command = await load(name);
  if (rest.includes("--help") || rest.includes("-h")) {
    console.log(`${command.summary}\n\nUsage: ${command.usage}`);
    return 0;
  }
  try {
    return await command.run(rest);
  } catch (err) {
    if (err instanceof UsageError) {
      console.error(`adhd ${name}: ${err.message}\nUsage: ${command.usage}`);
      return 2;
    }
    if (err instanceof ConfigError || err instanceof ThemeError) {
      console.error(`adhd ${name}: ${err.message}`);
      return 1;
    }
    throw err;
  }
}

process.exitCode = await main(process.argv.slice(2));
