import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadComponents } from "../src/component.ts";
import { themeStylesheet } from "../src/pages.ts";
import { type RunningServer, startServer } from "../src/serve.ts";
import { listThemes, loadTheme } from "../src/theme/compile.ts";
import { themeFontFiles } from "../src/theme/fonts.ts";

const registry = await loadComponents();
const root = realpathSync(mkdtempSync(join(tmpdir(), "adhd-gallery-")));
const home = join(root, "home");
const project = join(root, "proj");
const globalConfig = join(home, "config.yaml");
const GLOBAL_YAML = `# my global adhd settings
theme: swiss # was swiss
chrome:
  toc: false # no TOCs please
serve: { port: 5555 }
`;

let server: RunningServer;
let base = "";
const previousHome = process.env.ADHD_HOME;

beforeAll(async () => {
  process.env.ADHD_HOME = home;
  mkdirSync(home, { recursive: true });
  mkdirSync(join(project, ".git"), { recursive: true });
  mkdirSync(join(project, "docs"), { recursive: true });
  writeFileSync(globalConfig, GLOBAL_YAML);
  writeFileSync(join(project, "docs", "plain.md"), "# Plain\n\nNo toggles here.\n");
  writeFileSync(join(project, "docs", "quiet.md"), "---\nchrome: { toggles: false }\n---\n# Quiet\n");
  server = await startServer({ cwd: project, port: 0 });
  base = `http://127.0.0.1:${server.port}`;
});
afterAll(() => {
  server?.stop();
  process.env.ADHD_HOME = previousHome;
  rmSync(root, { recursive: true, force: true });
});

const get = async (path: string, headers: Record<string, string> = {}) => {
  const res = await fetch(base + path, { headers });
  return { status: res.status, type: res.headers.get("content-type"), text: await res.text() };
};
const pin = (body: unknown) =>
  fetch(`${base}/__adhd/pin`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("/gallery", () => {
  test("shows every registered Component's example with its name and useWhen", async () => {
    const { status, text } = await get("/gallery");
    expect(status).toBe(200);
    expect(registry.size).toBeGreaterThan(0);
    for (const [name, c] of registry) {
      expect(text).toContain(`<section class="adhd-gallery-item" id="component-${name}">`);
      expect(text).toContain(`<h2><code>x-${name}</code> <a class="adhd-gallery-try" href="/playground?component=${name}">Try it</a></h2>`);
      expect(text).toContain(Bun.escapeHTML(c.def.useWhen));
      // The example is rendered, not shown as an unknown tag, and its style ships.
      expect(text).toContain(`class="x-${name}`);
      if (c.style) expect(text).toContain(`/* ${name} */`);
    }
    expect(text).not.toContain('class="adhd-error adhd-problems"');
  });

  test("renders under ?theme= and ?mode=, with the switcher listing every Theme", async () => {
    const { text } = await get("/gallery?theme=terminal&mode=dark");
    expect(text).toContain('<html lang="en" data-theme="terminal" data-mode="dark">');
    expect(text).toContain(themeStylesheet(loadTheme("terminal")));
    for (const t of listThemes()) expect(text).toContain(`<option value="${t}"`);
    expect(text).toContain('<option value="terminal" selected>');
  });

  test("the index links to the Gallery", async () => {
    expect((await get("/")).text).toContain('<a href="/gallery">');
  });
});

describe("Theme switcher", () => {
  test("its stylesheet route returns the chosen Theme's CSS", async () => {
    for (const name of ["paper", "terminal"]) {
      const res = await get(`/__adhd/theme/${name}.css`);
      expect(res.status).toBe(200);
      expect(res.type).toStartWith("text/css");
      expect(res.text).toBe(themeStylesheet(loadTheme(name)));
    }
    expect((await get("/__adhd/theme/paper.css")).text).not.toBe((await get("/__adhd/theme/terminal.css")).text);
    expect((await get("/__adhd/theme/nope.css")).status).toBe(404);
    expect((await get("/__adhd/theme/..%2Fpackage.css")).status).toBe(404);
  });

  test("Doc Pages get the switcher in serve when toggles are on, and honour ?theme=", async () => {
    const plain = (await get("/project/plain.md?theme=paper")).text;
    expect(plain).toContain('data-toggle="theme"');
    expect(plain).toContain('data-theme="paper"');
    expect(plain).toContain('<style id="adhd-theme">');
    const quiet = (await get("/project/quiet.md")).text;
    expect(quiet).not.toContain('data-toggle="theme"');
    expect(quiet).not.toContain('data-toggle="mode"');
  });

  test("the reader's pick persists: a page without ?theme= renders the Theme in the adhd-theme cookie; ?theme= wins; unknown names are ignored", async () => {
    expect((await get("/project/plain.md", { cookie: "x=1; adhd-theme=paper" })).text).toContain('data-theme="paper"');
    expect((await get("/", { cookie: "adhd-theme=terminal" })).text).toContain('data-theme="terminal"');
    expect((await get("/project/plain.md?theme=terminal", { cookie: "adhd-theme=paper" })).text).toContain('data-theme="terminal"');
    const unknown = (await get("/project/plain.md", { cookie: "adhd-theme=nope" })).text;
    const fallback = (await get("/project/plain.md")).text.match(/data-theme="([^"]+)"/)![1];
    expect(unknown).toContain(`data-theme="${fallback}"`);
    expect(unknown).not.toContain('class="adhd-error adhd-problems"');
    const malformed = await get("/project/plain.md", { cookie: "adhd-theme=%E0%A4%A" });
    expect(malformed.status).toBe(200);
    expect(malformed.text).toContain(`data-theme="${fallback}"`);
  });
});

describe("site layout in serve", () => {
  test("Collection Docs get their built site's sidebar, previous/next and search, with serve URLs", async () => {
    mkdirSync(join(project, "docs", "guide"), { recursive: true });
    writeFileSync(join(project, "docs", "guide", "index.md"), "# Guide home\n\nStart here.\n");
    writeFileSync(join(project, "docs", "guide", "setup.md"), "# Setup\n\nInstall the zebra package.\n");
    const setup = (await get("/project/guide/setup.md?theme=paper")).text;
    expect(setup).toContain('<nav id="adhd-site-nav"');
    // The folder's index.md titles its section and links it; links keep the preview query.
    expect(setup).toContain('<a class="adhd-site-section-title" href="/project/guide/index.md?theme=paper">Guide home</a>');
    expect(setup).toContain('<li><a href="/project/guide/setup.md?theme=paper" aria-current="page">Setup</a></li>');
    expect(setup).toContain('<a class="adhd-pager-prev" href="/project/guide/index.md?theme=paper">');
    // Serve's preview switcher stands in for the reader's Theme menu.
    expect(setup).toContain('data-toggle="theme"');
    expect(setup).not.toContain('data-toggle="site-theme"');
    const search = await get("/__adhd/search/project.js");
    expect(search.type).toStartWith("text/javascript");
    expect(search.text).toContain('"u":"/project/guide/setup.md"');
    expect(search.text).toContain("zebra package");
    expect((await get("/__adhd/site.js")).status).toBe(200);
    expect((await get("/__adhd/search/nope.js")).status).toBe(404);
    // The index keeps its own layout.
    expect((await get("/")).text).not.toContain('<nav id="adhd-site-nav"');
  });
});

describe("pin", () => {
  test("global scope rewrites only `theme:` in $ADHD_HOME/config.yaml, and the next render uses it", async () => {
    expect((await get("/")).text).toContain('data-theme="swiss"');
    const res = await pin({ theme: "paper", scope: "global" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ file: globalConfig });
    expect(readFileSync(globalConfig, "utf8")).toBe(GLOBAL_YAML.replace("theme: swiss", "theme: paper"));
    expect((await get("/")).text).toContain('data-theme="paper"');
  });

  test("project scope creates .adhd.yaml at the project root, which then wins over global", async () => {
    const res = await pin({ theme: "terminal", scope: "project" });
    const file = join(project, ".adhd.yaml");
    expect(await res.json()).toEqual({ file });
    expect(readFileSync(file, "utf8")).toBe("theme: terminal\n");
    expect((await get("/gallery")).text).toContain('data-theme="terminal"');
  });

  test("project scope keeps other keys and comments of an existing .adhd.yaml", async () => {
    const file = join(project, ".adhd.yaml");
    writeFileSync(file, "# project settings\ndiagrams: mermaid # keep\ntheme: terminal\n");
    expect((await pin({ theme: "swiss", scope: "project" })).status).toBe(200);
    expect(readFileSync(file, "utf8")).toBe("# project settings\ndiagrams: mermaid # keep\ntheme: swiss\n");
  });

  test("rejects unknown Themes and scopes without writing", async () => {
    const before = readFileSync(globalConfig, "utf8");
    expect((await pin({ theme: "nope", scope: "global" })).status).toBe(400);
    expect((await pin({ theme: "paper", scope: "everywhere" })).status).toBe(400);
    expect((await fetch(`${base}/__adhd/pin`)).status).toBe(405);
    expect(readFileSync(globalConfig, "utf8")).toBe(before);
  });
});

describe("fonts", () => {
  const families = (name: string) => [...new Set(themeFontFiles(loadTheme(name)).map((f) => f.family))].sort();

  test("a Theme uses the bundled families its font stacks name first, and only those", () => {
    expect(families("paper")).toEqual(["JetBrains Mono", "Source Serif 4"]);
    expect(families("swiss")).toEqual(["Inter", "JetBrains Mono"]);
    expect(families("terminal")).toEqual(["JetBrains Mono"]);
    expect(families("familiar")).toEqual([]);
  });

  test("@font-face rules appear only for the Theme's fonts", () => {
    const faces = (name: string) => [...themeStylesheet(loadTheme(name)).matchAll(/font-family: "([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(faces("paper"))).toEqual(new Set(["Source Serif 4", "JetBrains Mono"]));
    expect(faces("terminal")).toEqual(["JetBrains Mono", "JetBrains Mono"]);
    expect(faces("familiar")).toEqual([]);
  });

  test("every @font-face URL serves a woff2 file", async () => {
    const css = themeStylesheet(loadTheme("paper"));
    const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]!);
    expect(urls.length).toBe(4);
    for (const url of urls) {
      const res = await fetch(base + url);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("font/woff2");
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString("latin1")).toBe("wOF2");
    }
    expect((await get("/__adhd/fonts/inter/OFL.txt")).status).toBe(404);
  });
});

describe("/playground", () => {
  const render = (body: unknown) =>
    fetch(`${base}/__adhd/render`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  test("offers every Component, preloads the requested example and renders it before any script runs", async () => {
    const { status, text } = await get("/playground?component=compare&theme=paper");
    expect(status).toBe(200);
    for (const name of registry.keys()) expect(text).toContain(`<option value="${name}"`);
    expect(text).toContain('<option value="compare" selected>');
    expect(text).toContain(Bun.escapeHTML(registry.get("compare")!.def.example));
    // The preview iframe holds a full Page of the example under the chosen Theme.
    const srcdoc = text.match(/srcdoc="([^"]*)"/)![1]!;
    expect(srcdoc).toContain("x-compare");
    expect(srcdoc).toContain("data-theme=&quot;paper&quot;");
    expect(text).toContain('data-toggle="theme"');
    // Every Component's example ships for the picker, safely inside its script element.
    const data = JSON.parse(text.match(/<script type="application\/json" id="adhd-play-data">([\s\S]*?)<\/script>/)![1]!);
    expect(data.components.map((c: { name: string }) => c.name).sort()).toEqual([...registry.keys()].sort());
    expect(text).not.toContain("/__adhd/events");
  });

  test("every inline script parses (a stray closing script tag would cut one short)", async () => {
    const { text } = await get("/playground");
    const scripts = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(scripts.length).toBeGreaterThan(0);
    for (const body of scripts) expect(() => new Function(body)).not.toThrow();
  });

  test("an unknown ?component= falls back to the callout example", async () => {
    expect((await get("/playground?component=nope")).text).toContain('<option value="callout" selected>');
  });

  test("renders source as a Page under the requested Theme and Mode, with the Component's style and script", async () => {
    const res = await render({ source: '<x-tabs>\n<x-tab label="Bun">\n\n`bun add zod`\n\n</x-tab>\n</x-tabs>\n', theme: "terminal", mode: "dark" });
    expect(res.status).toBe(200);
    const { page, diagnostics } = (await res.json()) as { page: string; diagnostics: unknown[] };
    expect(diagnostics).toEqual([]);
    expect(page).toContain('<html lang="en" data-theme="terminal" data-mode="dark">');
    expect(page).toContain(themeStylesheet(loadTheme("terminal")));
    expect(page).toContain(registry.get("tabs")!.client!);
    expect(page).not.toContain('data-toggle="theme"');
  });

  test("reports check problems with their source lines", async () => {
    const res = await render({ source: "# Hi\n\n<x-nope></x-nope>\n\n<p style=\"color: red\">x</p>\n" });
    const { diagnostics } = (await res.json()) as { diagnostics: { code: string; line: number }[] };
    expect(diagnostics.map((d) => [d.code, d.line])).toEqual(
      expect.arrayContaining([["unknown-component", 3], ["style-attribute", 5]]),
    );
  });

  test("rejects a malformed request and anything but POST", async () => {
    expect((await render({ source: 1 })).status).toBe(400);
    expect((await render({ source: "x", extra: true })).status).toBe(400);
    expect((await get("/__adhd/render")).status).toBe(405);
  });

  test("the index links to the playground", async () => {
    expect((await get("/")).text).toContain('<a href="/playground">Playground</a>');
  });
});
