/** A CLI command module: `src/cli/commands/<name>.ts` default-exports one; the file name is the command name. */
export interface Command {
  summary: string;
  usage: string;
  /** Returns the process exit code. */
  run(args: string[]): Promise<number>;
}

export function defineCommand(command: Command): Command {
  return command;
}

export class UsageError extends Error {}
