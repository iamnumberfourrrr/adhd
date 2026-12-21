import { existsSync, type FSWatcher, mkdirSync, readFileSync, statSync, watch } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { loadComponents, reloadComponents } from "./component.ts";
import {
  type Config,
  ConfigError,
  configFileCandidates,
  configFileForScope,
  formatZodIssues,
  loadConfig,
  writeConfigValue,
} from "./config.ts";
import { prepareDoc } from "./doc/render.ts";
import { PIN_ROUTE, renderGalleryPage } from "./gallery.ts";
import { escapeHtml } from "./html.ts";
import { SITE_CLIENT, THEME_COOKIE, THEME_CSS_ROUTE } from "./chrome/page.ts";
import {
  GALLERY_ROUTE,
  PLAYGROUND_ROUTE,
  type PageOptions,
  renderDocPage,
  renderIndexPage,
  SEARCH_ROUTE,
  SITE_SCRIPT_ROUTE,
  serveSearch,
  serveSite,
  themeStylesheet,
} from "./pages.ts";
import { RENDER_ROUTE, RenderRequest, renderPlaygroundPage, renderPreview } from "./playground.ts";
import { adhdHome, COMPONENTS_DIR, themeDirs } from "./paths.ts";
import { listThemes, loadTheme, ThemeError } from "./theme/compile.ts";
import { fontFileForRoute } from "./theme/fonts.ts";
import { mimeType, serveHttp } from "./runtime.ts";

const PinRequest = z.object({ theme: z.string().min(1), scope: z.enum(["global", "project"]) }).strict();

/** The Theme the reader last picked in a switcher (the `adhd-theme` cookie), when it still exists. */
function cookieTheme(req: Request): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [key, value = ""] = part.trim().split("=");
    if (key !== THEME_COOKIE) continue;
    let name: string;
    try {
      name = decodeURIComponent(value);
    } catch {
      return undefined; // a malformed escape, e.g. a hand-edited cookie
    }
    return listThemes().includes(name) ? name : undefined;
  }
  return undefined;
}

export const EVENTS_PATH = "/__adhd/events";
const LIVE_RELOAD_SCRIPT = `(()=>{const es=new EventSource(${JSON.stringify(EVENTS_PATH)});es.addEventListener("reload",()=>location.reload())})();`;
const KEEPALIVE_MS = 15_000;
const DEBOUNCE_MS = 60;
const RETRY_WATCH_MS = 2_000;

export interface ServeOptions {
  cwd: string;
  /** Overrides `serve.port`; 0 picks a free port. */
  port?: number;
  log?: (line: string) => void;
  /** Where Components load from (default: the bundled `src/components/`); watched so new or edited Components show up without a restart. */
  componentsDir?: string;
}

export interface RunningServer {
  url: string;
  port: number;
  stop(): void;
}

const encoder = new TextEncoder();

export async function startServer(options: ServeOptions): Promise<RunningServer> {
  const log = options.log ?? (() => {});
  const componentsDir = options.componentsDir ?? COMPONENTS_DIR;
  let registry = await loadComponents(componentsDir);
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
  let config: Config = loadConfig(options.cwd);

  const send = (chunk: string) => {
    const bytes = encoder.encode(chunk);
    for (const c of clients) {
      try {
        c.enqueue(bytes);
      } catch {
        clients.delete(c);
      }
    }
  };

  let pending: Timer | undefined;
  const changed = new Set<string>();
  let componentsChanged = false;
  const notify = (path: string) => {
    changed.add(path);
    clearTimeout(pending);
    pending = setTimeout(async () => {
      const paths = [...changed];
      changed.clear();
      if (componentsChanged) {
        componentsChanged = false;
        try {
          registry = await reloadComponents(componentsDir);
        } catch (err) {
          // A half-written Component: keep the last good registry; the next save retries.
          log(`components: ${(err as Error).message}`);
          return;
        }
      }
      log(`changed: ${paths.join(", ")}`);
      send(`event: reload\ndata: ${JSON.stringify({ paths })}\n\n`);
    }, DEBOUNCE_MS);
  };

  // Watchers: Collections (recursive), Themes (recursive), and the config files' directories (filtered).
  let watchers: FSWatcher[] = [];
  let retry: Timer | undefined;
  const watchDir = (dir: string, recursive: boolean, filter?: (name: string) => boolean): boolean => {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return false;
    const w = watch(dir, { recursive }, (_event, name) => {
      const file = name ? join(dir, String(name)) : dir;
      if (filter && !filter(basename(file))) return;
      notify(file);
    });
    watchers.push(w);
    return true;
  };
  // Components never move, so their watcher outlives `setupWatchers`.
  const componentWatcher = watch(componentsDir, { recursive: true }, (_event, name) => {
    componentsChanged = true;
    notify(name ? join(componentsDir, String(name)) : componentsDir);
  });
  const setupWatchers = () => {
    for (const w of watchers) w.close();
    watchers = [];
    clearInterval(retry);
    const scratch = config.collections.find((c) => c.name === "scratch");
    if (scratch && scratch.path.startsWith(adhdHome() + sep)) mkdirSync(scratch.path, { recursive: true });
    const missing = config.collections.filter((c) => !watchDir(c.path, true)).map((c) => c.path);
    mkdirSync(join(adhdHome(), "themes"), { recursive: true });
    for (const dir of themeDirs()) watchDir(dir, true);
    const candidates = configFileCandidates(options.cwd);
    mkdirSync(dirname(candidates.global), { recursive: true });
    const isConfig = (name: string) => name === basename(candidates.global) || name === ".adhd.yaml";
    for (const dir of new Set([dirname(candidates.global), ...candidates.project.map((f) => dirname(f))])) {
      watchDir(dir, false, (name) => {
        if (!isConfig(name)) return false;
        // Config changes can move Collections: reload and re-watch.
        try {
          config = loadConfig(options.cwd);
          setupWatchers();
        } catch (err) {
          log(String(err));
        }
        return true;
      });
    }
    if (missing.length > 0) {
      retry = setInterval(() => {
        if (missing.some((p) => existsSync(p))) {
          setupWatchers();
          notify(missing.join(", "));
        }
      }, RETRY_WATCH_MS);
    }
  };
  setupWatchers();

  const keepalive = setInterval(() => send(": ping\n\n"), KEEPALIVE_MS);

  const page = (body: string, status = 200) =>
    new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  const errorPage = (status: number, message: string) =>
    page(`<!doctype html><meta charset="utf-8"><title>${status}</title><pre>${escapeHtml(message)}</pre>`, status);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

  /** POST `{ theme, scope }`: write `theme:` into the scope's config file, keeping its other keys and comments. */
  const pin = async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json(405, { error: "use POST" });
    const body = PinRequest.safeParse(await req.json().catch(() => undefined));
    if (!body.success) return json(400, { error: formatZodIssues(body.error) });
    const { theme, scope } = body.data;
    if (!listThemes().includes(theme)) return json(400, { error: `No Theme "${theme}"` });
    try {
      loadTheme(theme);
      const file = writeConfigValue(configFileForScope(options.cwd, scope), "theme", theme);
      log(`pinned theme ${theme} in ${file}`);
      return json(200, { file });
    } catch (err) {
      if (err instanceof ThemeError || err instanceof ConfigError) return json(400, { error: err.message });
      throw err;
    }
  };

  const server = await serveHttp({
    port: options.port ?? config.serve.port,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === EVENTS_PATH) {
        let self: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            self = controller;
            clients.add(controller);
            controller.enqueue(encoder.encode(": connected\n\n"));
          },
          cancel() {
            clients.delete(self);
          },
        });
        return new Response(stream, {
          headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" },
        });
      }
      if (url.pathname.startsWith(THEME_CSS_ROUTE) && url.pathname.endsWith(".css")) {
        const name = decodeURIComponent(url.pathname.slice(THEME_CSS_ROUTE.length, -".css".length));
        if (!listThemes().includes(name)) return new Response(`No Theme "${name}"`, { status: 404 });
        try {
          return new Response(themeStylesheet(loadTheme(name)), {
            headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" },
          });
        } catch (err) {
          if (err instanceof ThemeError) return new Response(err.message, { status: 500 });
          throw err;
        }
      }
      const font = fontFileForRoute(url.pathname);
      if (font) {
        return new Response(readFileSync(font.path), {
          headers: { "content-type": "font/woff2", "cache-control": "public, max-age=86400" },
        });
      }
      if (url.pathname === SITE_SCRIPT_ROUTE) {
        return new Response(SITE_CLIENT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
      }
      if (url.pathname === PIN_ROUTE) return pin(req);
      try {
        config = loadConfig(options.cwd);
      } catch (err) {
        return errorPage(500, String(err));
      }
      const mode = url.searchParams.get("mode");
      const pageOptions: PageOptions = {
        config,
        registry,
        scripts: [LIVE_RELOAD_SCRIPT],
        preview: {
          themes: listThemes(),
          theme: url.searchParams.get("theme") ?? cookieTheme(req),
          mode: mode === "light" || mode === "dark" ? mode : undefined,
        },
      };
      try {
        if (url.pathname === "/") return page(renderIndexPage(pageOptions));
        if (url.pathname.startsWith(SEARCH_ROUTE) && url.pathname.endsWith(".js")) {
          const name = decodeURIComponent(url.pathname.slice(SEARCH_ROUTE.length, -".js".length));
          const collection = config.collections.find((c) => c.name === name);
          if (!collection) return new Response(`No Collection "${name}"`, { status: 404 });
          return new Response(serveSearch(collection, registry), {
            headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" },
          });
        }
        if (url.pathname === GALLERY_ROUTE) {
          const pinFiles = { global: configFileForScope(options.cwd, "global"), project: configFileForScope(options.cwd, "project") };
          await Promise.all(
            [...registry.values()].map((c) => prepareDoc(c.def.example, { registry, diagrams: config.diagrams })),
          );
          return page(renderGalleryPage(pageOptions, pinFiles));
        }
        if (url.pathname === PLAYGROUND_ROUTE) {
          return page(await renderPlaygroundPage(pageOptions, url.searchParams.get("component") ?? undefined));
        }
        if (url.pathname === RENDER_ROUTE) {
          if (req.method !== "POST") return json(405, { error: "use POST" });
          const body = RenderRequest.safeParse(await req.json().catch(() => undefined));
          if (!body.success) return json(400, { error: formatZodIssues(body.error) });
          const { source, theme, mode } = body.data;
          return json(200, await renderPreview(source, { config, registry, theme, mode }));
        }
        const parts = url.pathname.split("/").slice(1).map(decodeURIComponent);
        const collection = config.collections.find((c) => c.name === parts[0]);
        if (!collection || parts.length < 2) return errorPage(404, `Not found: ${url.pathname}`);
        const file = resolve(collection.path, ...parts.slice(1));
        const rel = relative(collection.path, file);
        if (rel.startsWith("..") || rel === "" || !existsSync(file) || !statSync(file).isFile()) {
          return errorPage(404, `Not found: ${url.pathname}`);
        }
        if (file.toLowerCase().endsWith(".md")) {
          await prepareDoc(readFileSync(file, "utf8"), { registry, docPath: file, diagrams: config.diagrams });
          // Collection Docs get the site layout of their built site; the query keeps the preview Theme and Mode on its links.
          const site = serveSite(collection, { rel: rel.split(sep).join("/"), path: file }, pageOptions, url.search);
          return page(renderDocPage({ path: file, collection: collection.name }, pageOptions, site));
        }
        const type = mimeType(file);
        return new Response(readFileSync(file), type ? { headers: { "content-type": type } } : undefined);
      } catch (err) {
        return errorPage(500, (err as Error).stack ?? String(err));
      }
    },
  });

  return {
    url: `http://localhost:${server.port}/`,
    port: server.port,
    stop() {
      clearInterval(keepalive);
      clearInterval(retry);
      clearTimeout(pending);
      componentWatcher.close();
      for (const w of watchers) w.close();
      for (const c of clients) {
        try {
          c.close();
        } catch {}
      }
      server.stop();
    },
  };
}
