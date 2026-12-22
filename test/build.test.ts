import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { buildCollections, buildDoc } from "../src/build/index.ts";
import { weightRanges } from "../src/build/fonts.ts";
import { buildVersions } from "../src/build/versions.ts";
import { loadComponents } from "../src/component.ts";
import { loadConfig } from "../src/config.ts";
import { renderDocPage, renderIndexPage } from "../src/pages.ts";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { loadTheme } from "../src/theme/compile.ts";
import { BUNDLED_FONTS, themeFontFiles } from "../src/theme/fonts.ts";
import { tempDir } from "./helpers.ts";

const registry = await loadComponents();
const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");
// 1x1 transparent PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

let dir: string;
let project: string;
beforeEach(() => {
  dir = tempDir();
  process.env.ADHD_HOME = join(dir, "home");
  project = join(dir, "proj");
  mkdirSync(join(project, "docs", "sub"), { recursive: true });
  mkdirSync(join(project, ".git"));
  // Paper uses bundled fonts (serif body, mono code), so the build has fonts to subset.
  writeFileSync(join(project, ".adhd.yaml"), "theme: paper\n");
});

const write = (rel: string, text: string | Buffer) => {
  const path = join(project, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};

const DOC = `---
title: Release notes
---

<x-tldr>
Ship it on **Friday**; see [the plan](plan.md#rollout) and [the vendor docs](https://vendor.example/guide).
</x-tldr>

![diagram](img/flow.png)

<x-tabs>
<x-tab label="macOS">

Run the installer.

</x-tab>
<x-tab label="Linux">

Use the package.

</x-tab>
</x-tabs>

\`\`\`sh
curl http://inside.code.example/install.sh
\`\`\`
`;

/** Every `href`/`src` value and every `url(...)` in a file. */
const refs = (html: string) => [
  ...[...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]!),
  ...[...html.matchAll(/url\("([^"]*)"\)/g)].map((m) => m[1]!),
];

describe("adhd build <doc>", () => {
  test("one self-contained file: inlined subset fonts and assets, no serve-only bits, other Docs as text", async () => {
    write("docs/plan.md", "# Rollout plan\n\n## Rollout\n");
    write("docs/img/flow.png", PNG);
    const doc = write("docs/notes.md", DOC);
    const out = join(dir, "elsewhere", "notes.html");
    const result = await buildDoc(doc, out, loadConfig(project), registry);
    expect(result).toEqual({ ok: true, written: [out] });
    const html = readFileSync(out, "utf8");

    // Only the user's link and the credit link are external; code stays code.
    expect([...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0])).toEqual([
      "https://vendor.example/guide",
      "http://inside.code.example/install.sh",
      "https://github.com/iamnumberfourrrr/adhd",
    ]);
    expect(html.replace(/<[^>]+>/g, "")).toContain("curl http://inside.code.example/install.sh");
    expect(html).not.toContain("/__adhd/");
    for (const ref of refs(html)) {
      expect(ref.startsWith("data:") || ref.startsWith("#") || ref === "https://vendor.example/guide" || ref === "https://github.com/iamnumberfourrrr/adhd").toBe(true);
    }
    expect(html).toContain('src="data:image/png;base64,');

    // The link to another Doc becomes plain text naming it.
    expect(html).not.toMatch(/href="[^"]*\.md/);
    expect(html).toContain("the plan<span");
    expect(html).toContain("Rollout plan");

    // Fonts: data URLs, each a subset much smaller than the bundled file.
    const faces = [...html.matchAll(/@font-face \{ font-family: "([^"]+)"; src: url\("([^"]+)"\)[^}]*font-style: (\w+);/g)];
    expect(faces.length).toBeGreaterThanOrEqual(2);
    for (const [, family, url, style] of faces) {
      expect(url!.startsWith("data:font/woff2;base64,")).toBe(true);
      const subset = Buffer.from(url!.slice("data:font/woff2;base64,".length), "base64");
      const original = BUNDLED_FONTS.get(family!)!.find((f) => f.style === style)!;
      expect(subset.length).toBeLessThan(readFileSync(original.path).length / 3);
    }

    // Scripts: the used interactive Component and the Mode toggle; no Theme switcher or live reload.
    expect(html).toContain(registry.get("tabs")!.client!);
    expect(html).not.toContain(registry.get("command")!.client!);
    expect(html).toContain('data-toggle="mode"');
    expect(html).not.toContain('data-toggle="theme"');
    expect(html).not.toContain("EventSource");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('data-toggle="doc-theme"');
  });

  test("chrome.themes adds a Theme menu: every listed Theme's Tokens inline, fonts only for the Doc's own", async () => {
    const doc = write("docs/notes.md", "---\nchrome:\n  themes: [swiss, terminal]\n---\n# Notes\n\nBody.\n");
    const out = join(dir, "notes.html");
    expect((await buildDoc(doc, out, loadConfig(project), registry)).ok).toBe(true);
    const html = readFileSync(out, "utf8");
    expect([...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1])).toEqual(["paper", "swiss", "terminal"]);
    for (const name of ["paper", "swiss", "terminal"]) expect(html).toContain(`:root[data-theme="${name}"] {`);
    const families = new Set([...html.matchAll(/@font-face \{ font-family: "([^"]+)"/g)].map((m) => m[1]));
    expect(families).toEqual(new Set(themeFontFiles(loadTheme("paper")).map((f) => f.family)));

    write("docs/notes.md", "---\nchrome:\n  themes: [no-such-theme]\n---\n# Notes\n");
    const failed = await buildDoc(doc, join(dir, "bad.html"), loadConfig(project), registry);
    expect(failed.ok).toBe(false);
    expect(existsSync(join(dir, "bad.html"))).toBe(false);
  });
});

describe("chrome.credit", () => {
  test("built pages carry the 'Made with adhd' footer; chrome.credit: false removes it; serve previews never show it", async () => {
    // familiar uses system fonts, so nothing is subset and the builds stay quick.
    write(".adhd.yaml", "theme: familiar\n");
    const doc = write("docs/notes.md", "# Notes\n");
    const config = loadConfig(project);
    const out = join(dir, "notes.html");
    await buildDoc(doc, out, config, registry);
    expect(readFileSync(out, "utf8")).toContain('<footer class="adhd-credit">');
    await buildCollections(config.collections.filter((c) => c.name === "project"), join(dir, "site"), config, registry);
    for (const page of ["index.html", "notes.html"]) expect(readFileSync(join(dir, "site", "project", page), "utf8")).toContain('<footer class="adhd-credit">');
    const preview = { themes: ["paper"] };
    expect(renderDocPage({ path: doc, collection: "project" }, { config, registry, preview })).not.toContain('<footer class="adhd-credit">');
    expect(renderIndexPage({ config, registry, preview })).not.toContain('<footer class="adhd-credit">');

    write(".adhd.yaml", "theme: familiar\nchrome: { credit: false }\n");
    await buildDoc(doc, out, loadConfig(project), registry);
    expect(readFileSync(out, "utf8")).not.toContain('<footer class="adhd-credit">');
  }, 20_000);
});

describe("adhd build <collection>", () => {
  test("static site: index, mirrored pages, rewritten links that resolve, shared assets", async () => {
    write("README.md", "# Readme outside the Collection\n");
    write("docs/img/flow.png", PNG);
    write("docs/notes.md", DOC);
    write("docs/plan.md", "---\nstatus: review\n---\n# Rollout plan\n\n## Rollout\n\nBack to [notes](notes.md), the [team page](sub/team.md#who) and the [readme](../README.md).\n");
    write("docs/sub/team.md", "# Team\n\n## Who\n\nSee [the plan](../plan.md#rollout).\n\n<x-command>\n$ make deploy\n</x-command>\n");
    const config = loadConfig(project);
    const out = join(dir, "site");
    const result = await buildCollections(config.collections.filter((c) => c.name === "project"), out, config, registry);
    expect(result.ok).toBe(true);
    const site = join(out, "project");

    const pages = ["index.html", "notes.html", "plan.html", "sub/team.html"];
    for (const page of pages) expect(existsSync(join(site, page))).toBe(true);
    expect(existsSync(join(site, "img", "flow.png"))).toBe(true);

    const plan = readFileSync(join(site, "plan.html"), "utf8");
    expect(plan).toContain('href="sub/team.html#who"');
    expect(plan).toContain('href="notes.html"');
    expect(plan).toContain("Readme outside the Collection");
    expect(plan).not.toMatch(/href="[^"]*\.md/);
    expect(readFileSync(join(site, "index.html"), "utf8")).toContain('href="sub/team.html"');

    // Every local reference of every page and stylesheet points at a file that exists.
    const files = [...pages, ...[...new Bun.Glob("assets/**/*.css").scanSync(site)]];
    for (const file of files) {
      const text = readFileSync(join(site, file), "utf8");
      for (const ref of refs(text)) {
        if (/^(?:[a-z]+:|#)/.test(ref)) continue;
        const target = resolve(dirname(join(site, file)), decodeURIComponent(ref.replace(/[?#].*$/, "")));
        expect(existsSync(target), `${file} → ${ref}`).toBe(true);
      }
    }
    // Shared assets: base styles, the Theme, one stylesheet of the used Components only, the interactive ones'
    // scripts, subset fonts. Each is named by a hash of its content, so a host can cache it for good.
    const assets = [...new Bun.Glob("assets/**/*").scanSync(site)].sort();
    for (const asset of assets) {
      const hash = asset.match(/\.([0-9a-f]{8})\.\w+$/)?.[1];
      expect(hash, asset).toBe(new Bun.CryptoHasher("sha256").update(readFileSync(join(site, asset))).digest("hex").slice(0, 8));
    }
    const named = (pattern: string) => assets.filter((a) => new RegExp(`^assets/${pattern}\\.[0-9a-f]{8}\\.\\w+$`).test(a));
    for (const name of ["shared", "site", "search", "themes/paper", "components/tabs", "components/command"]) expect(named(name), name).toHaveLength(1);
    expect(named("components")).toHaveLength(1);
    const componentCss = readFileSync(join(site, named("components")[0]!), "utf8");
    expect(componentCss).toContain(registry.get("tabs")!.style);
    expect(componentCss).not.toContain(registry.get("compare")!.style);
    expect(assets.filter((a) => a.endsWith(".woff2")).length).toBeGreaterThanOrEqual(2);
    const team = readFileSync(join(site, "sub/team.html"), "utf8");
    expect(team).toContain(`href="../${named("themes/paper")[0]}"`);
    expect(team).toContain(`src="../${named("components/command")[0]}"`);
    expect(team).not.toContain("components/tabs.");
    // Site pages share keyboard scrolling and the Mode toggle through the site script instead of inlining them.
    expect(team).not.toContain("overflowX");
    expect(team).not.toContain("prefers-color-scheme");
    expect(readFileSync(join(site, named("site")[0]!), "utf8")).toContain("overflowX");
  });

  test("site chrome: ordered sidebar with folder sections, previous/next, every Theme, search over the pages", async () => {
    write("docs/zeta.md", "---\norder: 1\n---\n# Zeta first\n\nBody.\n");
    write("docs/alpha.md", "# Alpha\n\nBody about retries.\n");
    write("docs/sub/team.md", "# Team\n\n## Who\n\nThe on-call rota.\n");
    const config = loadConfig(project);
    const out = join(dir, "site");
    expect((await buildCollections(config.collections.filter((c) => c.name === "project"), out, config, registry)).ok).toBe(true);
    const site = join(out, "project");
    const alpha = readFileSync(join(site, "alpha.html"), "utf8");
    // `order` first, then by title; a folder is its own section after the top level.
    const nav = [...alpha.matchAll(/<li><a href="[^"]+"( aria-current="page")?>([^<]+)<\/a>/g)].map((m) => `${m[1] ? "*" : ""}${m[2]}`);
    expect(nav).toEqual(["Zeta first", "*Alpha", "Team"]);
    expect(alpha).toContain('<div class="adhd-site-section-title">sub</div>');
    expect(alpha).toContain('<a class="adhd-pager-prev" href="zeta.html">');
    expect(alpha).toContain('<a class="adhd-pager-next" href="sub/team.html">');
    // From a page in a folder, links climb back to the root.
    expect(readFileSync(join(site, "sub/team.html"), "utf8")).toContain('href="../alpha.html"');
    // Every Theme a reader can pick has its stylesheet; base (which familiar is) is not offered.
    const themes = [...alpha.matchAll(/<option value="([^"]+)" data-href="([^"]+)"/g)];
    expect(themes.map((t) => t[1])).toContain("paper");
    expect(themes.map((t) => t[1])).not.toContain("base");
    for (const t of themes) expect(existsSync(join(site, t[2]!)), t[2]).toBe(true);
    // Search covers every page's title, headings and text.
    const search = readFileSync(join(site, [...new Bun.Glob("assets/search.*.js").scanSync(site)][0]!), "utf8");
    for (const text of ["Zeta first", "on-call rota", '["Who","who"]']) expect(search).toContain(text);
  });

  test("site.editUrl adds an Edit this page link with the Doc's path from the project root", async () => {
    write(".adhd.yaml", "theme: paper\nsite: { editUrl: 'https://git.example/edit/main/{path}' }\n");
    write("docs/sub/team.md", "# Team\n");
    const config = loadConfig(project);
    const out = join(dir, "site");
    expect((await buildCollections(config.collections.filter((c) => c.name === "project"), out, config, registry)).ok).toBe(true);
    expect(readFileSync(join(out, "project/sub/team.html"), "utf8")).toContain('<a href="https://git.example/edit/main/docs/sub/team.md">Edit this page</a>');
    expect(readFileSync(join(out, "project/index.html"), "utf8")).not.toContain("Edit this page");
  });

  test("versions: the working tree as latest and each passing git tag in its own folder, with a version menu", async () => {
    rmSync(join(project, ".git"), { recursive: true });
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: project, stderr: "pipe" });
      if (!r.success) throw new Error(r.stderr.toString());
    };
    git("init", "-q");
    write("docs/old.md", "# Old\n");
    git("add", "-A");
    git("commit", "-qm", "one");
    git("tag", "v1.0");
    write("docs/broken.md", "# Broken\n\n<x-sparkle>x</x-sparkle>\n");
    git("add", "-A");
    git("commit", "-qm", "two");
    git("tag", "v1.1");
    rmSync(join(project, "docs/broken.md"));
    write("docs/new.md", "# New\n");
    const config = loadConfig(project);
    const out = join(dir, "site");
    const warnings: string[] = [];
    const result = await buildVersions(config.collections.find((c) => c.name === "project")!, out, config, registry, (w) => warnings.push(w));
    expect(result.ok).toBe(true);
    expect(warnings).toEqual(["skipped tag v1.1: 1 check error(s) in 1 Doc(s)"]);
    const site = join(out, "project");
    expect(existsSync(join(site, "latest/new.html"))).toBe(true);
    expect(existsSync(join(site, "v1.0/old.html"))).toBe(true);
    expect(existsSync(join(site, "v1.0/new.html"))).toBe(false);
    expect(existsSync(join(site, "v1.1"))).toBe(false);
    expect(readFileSync(join(site, "index.html"), "utf8")).toContain('url=latest/index.html"');
    const menu = [...readFileSync(join(site, "v1.0/old.html"), "utf8").matchAll(/<option value="([^"]+)"( selected)?>([^<]+)<\/option>/g)];
    expect(menu.filter((m) => m[1]!.endsWith("/index.html")).map((m) => `${m[2] ? "*" : ""}${m[3]}`)).toEqual(["latest", "*v1.0"]);
    for (const m of menu.filter((m) => m[1]!.endsWith("/index.html"))) expect(existsSync(resolve(site, "v1.0", m[1]!))).toBe(true);
  }, 60_000);

  test("variable fonts keep only the weights the Theme can ask for: body, headings and bold", () => {
    const paper = loadTheme("paper");
    const ranges = weightRanges([paper]);
    for (const file of themeFontFiles(paper)) expect({ file: file.name, range: ranges.get(file) }).toEqual({ file: file.name, range: { min: 400, max: 700 } });
  });
});

// Each test spawns `adhd build` as a process; a site build subsets every Theme's fonts, which takes a few seconds.
describe("adhd build (CLI)", () => {
  const adhd = (args: string[]) => {
    const p = Bun.spawnSync(["bun", MAIN, "build", ...args], {
      cwd: project,
      env: { ...process.env, ADHD_HOME: join(dir, "home") },
      stdout: "pipe",
      stderr: "pipe",
    });
    return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
  };

  test("a Doc with check errors fails the build and writes nothing", () => {
    write("docs/good.md", "# Good\n");
    write("docs/bad.md", '# Bad\n\n<x-sparkle>shiny</x-sparkle>\n\n<x-proscons option="A">\n+ <b style="color: red">loud</b>\n</x-proscons>\n');
    const single = adhd(["docs/bad.md", "--out", "out/bad.html"]);
    expect(single.code).toBe(1);
    expect(single.out).toContain("docs/bad.md:3:1: error");
    expect(single.out).toContain("[style-attribute]");
    expect(existsSync(join(project, "out"))).toBe(false);
    const all = adhd([]);
    expect(all.code).toBe(1);
    expect(existsSync(join(project, "dist"))).toBe(false);
  }, 20_000);

  test("no argument builds every Collection but scratch into build.out", () => {
    write("docs/good.md", "# Good\n");
    const scratch = join(dir, "home", "scratch", "proj");
    mkdirSync(scratch, { recursive: true });
    writeFileSync(join(scratch, "tmp.md"), "# Scratch\n");
    const r = adhd([]);
    expect(r.code).toBe(0);
    expect(existsSync(join(project, "dist/adhd/project/good.html"))).toBe(true);
    expect(existsSync(join(project, "dist/adhd/scratch"))).toBe(false);
  }, 20_000);
});
