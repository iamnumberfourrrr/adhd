/**
 * The few things adhd needs from its runtime that Bun and Node spell differently. Everything else uses `node:` modules,
 * which both runtimes provide, so adhd runs on either.
 */
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { delimiter, extname, join } from "node:path";
import { Readable } from "node:stream";

export const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

export interface RunResult {
  exitCode: number;
  success: boolean;
  stdout: string;
  stderr: string;
}

/** Runs `cmd` to completion. Output is captured unless `stdout`/`stderr` say "inherit" or "ignore". */
export function runSync(
  cmd: string[],
  options: { cwd?: string; stdout?: "pipe" | "inherit" | "ignore"; stderr?: "pipe" | "inherit" | "ignore" } = {},
): RunResult {
  const spawnOptions: SpawnSyncOptions = {
    cwd: options.cwd,
    stdio: ["ignore", options.stdout ?? "pipe", options.stderr ?? "pipe"],
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  };
  const p = spawnSync(cmd[0]!, cmd.slice(1), spawnOptions);
  const exitCode = p.error ? 127 : (p.status ?? 1);
  return {
    exitCode,
    success: exitCode === 0,
    stdout: (p.stdout as string | null) ?? "",
    stderr: (p.stderr as string | null) ?? (p.error ? String(p.error.message) : ""),
  };
}

/** The absolute path of `name` on PATH, or `undefined`. */
export function which(name: string): string | undefined {
  const exts = process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const file = join(dir, name + ext);
      try {
        accessSync(file, constants.X_OK);
        return file;
      } catch {}
    }
  }
  return undefined;
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wasm": "application/wasm",
};

/** The Content-Type for a file, by extension; empty when unknown. */
export function mimeType(path: string): string {
  return MIME[extname(path).toLowerCase()] ?? "";
}

export interface Server {
  port: number;
  stop(): void;
}

export interface ServeOptions {
  port: number;
  hostname: string;
  fetch(req: Request): Response | Promise<Response>;
}

/** An HTTP server answering with `fetch`. Resolves once it is listening. */
export async function serveHttp(options: ServeOptions): Promise<Server> {
  if (isBun) {
    const server = (globalThis as unknown as { Bun: { serve(o: object): { port: number; stop(force: boolean): void } } }).Bun.serve({
      port: options.port,
      hostname: options.hostname,
      idleTimeout: 0,
      fetch: options.fetch,
    });
    return { port: server.port, stop: () => server.stop(true) };
  }
  const server = createServer((req, res) => {
    handleNode(req, res, options).catch((err) => {
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(String((err as Error)?.stack ?? err));
    });
  });
  server.requestTimeout = 0;
  server.keepAliveTimeout = 5_000;
  await new Promise<void>((done, fail) => {
    server.once("error", fail);
    server.listen(options.port, options.hostname, () => {
      server.off("error", fail);
      done();
    });
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;
  return {
    port,
    stop() {
      server.close();
      server.closeAllConnections();
    },
  };
}

async function handleNode(req: IncomingMessage, res: ServerResponse, options: ServeOptions): Promise<void> {
  const url = `http://${req.headers.host ?? `${options.hostname}:${options.port}`}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(key, v);
  }
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const request = new Request(url, {
    method: req.method,
    headers,
    body: hasBody ? (Readable.toWeb(req) as unknown as ReadableStream<Uint8Array>) : undefined,
    signal: abort.signal,
    ...(hasBody ? { duplex: "half" } : {}),
  } as RequestInit);
  const response = await options.fetch(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  if (!response.body || req.method === "HEAD") {
    res.end();
    return;
  }
  res.flushHeaders();
  const reader = response.body.getReader();
  abort.signal.addEventListener("abort", () => reader.cancel().catch(() => {}));
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
  } catch {}
  res.end();
}
