/**
 * `adhd build`: Pages as static files. One Doc becomes a single self-contained `.html` (everything inlined, fonts
 * subset to the glyphs it shows); a Collection becomes a static site with a sidebar, search, a reader's Theme menu
 * and shared assets. Both run every Doc's `prepare` and `check` first and write nothing when any Doc has errors.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { type LinkedAssets, renderPage, SHARED_CSS, SITE_CLIENT, type SiteChrome } from "../chrome/page.ts";
import { type DocEntry, listCollectionDocs } from "../collections.ts";
import type { Registry } from "../component.ts";
import type { Collection, Config } from "../config.ts";
import type { Diagnostic } from "../diagnostics.ts";
import { plainText, prepareDoc } from "../doc/render.ts";
import { type DocPage, docPage, indexCollections, indexPage, type PageOptions, themeStylesheet, themeWithFallback } from "../pages.ts";
import { compileThemeCss, listThemes, loadTheme, type ResolvedTheme, ThemeError } from "../theme/compile.ts";
import { type FontFile, familyFontFiles, fontFaceCss, themeFontFiles } from "../theme/fonts.ts";
import { glyphText, subsetFonts, weightRanges } from "./fonts.ts";
import { dataUrl, rewriteRefs } from "./refs.ts";

/** Marks a folder `adhd build` wrote, so a rebuild may replace it. */
const MARKER = ".adhd-build";

export interface BuildProblems {
  /** Absolute path of the Doc (or `config` for Theme problems in the index). */
  file: string;
  diagnostics: Diagnostic[];
}

/** Either the files written, or the `check` errors that stopped the build before anything was written. */
export type BuildResult = { ok: true; written: string[] } | { ok: false; problems: BuildProblems[] };

/** A folder `adhd build` refuses to replace. */
export class BuildError extends Error {}

function isInside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !rel.startsWith(sep);
}

const errorsOf = (file: string, diagnostics: Diagnostic[]): BuildProblems[] => {
  const errors = diagnostics.filter((d) => d.severity === "error");
  return errors.length > 0 ? [{ file, diagnostics: errors }] : [];
};

/** Prepare, check and lay out every Doc; the problems are every Doc's errors. */
async function loadPages(
  entries: { path: string; collection?: string }[],
  options: PageOptions,
): Promise<{ pages: DocPage[]; problems: BuildProblems[] }> {
  const pages: DocPage[] = [];
  const problems: BuildProblems[] = [];
  for (const entry of entries) {
    const source = await Bun.file(entry.path).text();
    await prepareDoc(source, { registry: options.registry, docPath: entry.path, diagrams: options.config.diagrams });
    const page = docPage(entry, options);
    pages.push(page);
    problems.push(...errorsOf(entry.path, page.diagnostics));
  }
  return { pages, problems };
}

/** Font placeholders (private-use characters, so Doc text can't collide), replaced once the subsets exist. */
const FONT_SLOT = /\uE002(\d+)\uE003/g;

/** Build one Doc into a single self-contained `.html` at `out`. */
export async function buildDoc(path: string, out: string, config: Config, registry: Registry): Promise<BuildResult> {
  const collection = config.collections.find((c) => isInside(c.path, path))?.name;
  const { pages, problems } = await loadPages([{ path, collection }], { config, registry });
  if (problems.length > 0) return { ok: false, problems };
  const { input, doc, theme } = pages[0]!;
  const menu = menuThemes(theme, input.chrome.themes);
  if (!Array.isArray(menu)) return { ok: false, problems: [{ file: path, diagnostics: menu.problems }] };

  const fonts = [...new Set([...themeFontFiles(theme), ...familyFontFiles(doc.fonts)])];
  const slot = (f: FontFile) => `\uE002${fonts.indexOf(f)}\uE003`;
  const page = renderPage({
    ...input,
    // Other Docs are not in the file: their links become plain text naming them.
    content: rewriteRefs(input.content, path, { doc: () => undefined, asset: (target) => dataUrl(target) }),
    themeCss: menu.length > 0 ? menuStylesheet(theme, menu, slot) : themeStylesheet(theme, slot),
    themeMenu: menu.length > 0 ? menu.map((t) => t.name) : undefined,
    fontCss: fontFaceCss(familyFontFiles(doc.fonts), slot),
    problems: undefined,
  });
  const subsets = await subsetFonts(fonts, glyphText([page]), weightRanges([theme]));
  const html = page.replace(
    FONT_SLOT,
    (_, i: string) => `data:font/woff2;base64,${Buffer.from(subsets.get(fonts[Number(i)]!)!).toString("base64")}`,
  );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  return { ok: true, written: [out] };
}

/**
 * The Themes a single file's Theme menu offers (`chrome.themes`, with the Doc's own Theme first when the list leaves it
 * out); none when the list is empty. A name that does not load is a problem.
 */
function menuThemes(theme: ResolvedTheme, names: string[]): ResolvedTheme[] | { problems: Diagnostic[] } {
  if (names.length === 0) return [];
  const problems: Diagnostic[] = [];
  const themes = [theme];
  for (const name of new Set(names)) {
    if (name === theme.name) continue;
    try {
      themes.push(loadTheme(name));
    } catch (err) {
      if (!(err instanceof ThemeError)) throw err;
      problems.push({ severity: "error", code: "theme", message: `chrome.themes: ${err.message}`, line: 1, col: 1 });
    }
  }
  return problems.length > 0 ? { problems } : themes;
}

/**
 * Every menu Theme's Tokens, each scoped to `:root[data-theme="<name>"]` so setting the attribute switches Themes.
 * Only the Doc's own Theme brings its fonts; the others fall back to the system fonts their stacks name.
 */
function menuStylesheet(theme: ResolvedTheme, menu: ResolvedTheme[], fontUrl: (file: FontFile) => string): string {
  const faces = fontFaceCss(themeFontFiles(theme), fontUrl);
  const tokens = menu.map((t) => compileThemeCss(t).replaceAll(":root", `:root[data-theme=${JSON.stringify(t.name)}]`));
  return [...(faces ? [faces] : []), ...tokens].join("\n");
}

/** `<rel>.md` → `<rel>.html`. */
const htmlPath = (rel: string) => rel.replace(/\.md$/i, ".html");
/** A site-relative path as a URL path. */
const urlPath = (rel: string) => rel.split("/").map(encodeURIComponent).join("/");

/** One Doc as the sidebar sees it: `url` is its page, relative to the site root. */
interface NavDoc {
  rel: string;
  url: string;
  title: string;
  order?: number;
}

/** The sidebar: top-level Docs first, then one section per folder; within each, by `order`, then title. */
function siteSections(docs: NavDoc[]): { title?: string; docs: NavDoc[] }[] {
  const groups = new Map<string, NavDoc[]>();
  for (const d of docs) {
    const folder = d.rel.includes("/") ? d.rel.slice(0, d.rel.indexOf("/")) : "";
    groups.set(folder, [...(groups.get(folder) ?? []), d]);
  }
  const byOrder = (a: NavDoc, b: NavDoc) => (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) || a.title.localeCompare(b.title);
  return [...groups.keys()]
    .sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)))
    .map((folder) => ({ title: folder || undefined, docs: groups.get(folder)!.sort(byOrder) }));
}

/** Every Theme a site's reader can pick: bundled and user Themes but `base` (familiar is base). One that fails to load is left out; Docs using it report it. */
function siteThemes(): ResolvedTheme[] {
  return listThemes()
    .filter((name) => name !== "base")
    .flatMap((name) => {
      try {
        return [loadTheme(name)];
      } catch (err) {
        if (err instanceof ThemeError) return [];
        throw err;
      }
    });
}

/** Refuse to replace a non-empty folder that `adhd build` did not write. */
function assertReplaceable(dir: string): void {
  if (existsSync(dir) && readdirSync(dir).length > 0 && !existsSync(join(dir, MARKER))) {
    throw new BuildError(`${dir} exists and was not written by adhd build; remove it or pick another --out`);
  }
}

/**
 * Build each Collection into a static site at `<outBase>/<name>/`: `index.html`, one `.html` per Doc at its mirrored
 * path, shared `assets/`, local files the Docs reference copied alongside. Checks every Doc of every Collection first.
 */
export async function buildCollections(
  collections: Collection[],
  outBase: string,
  config: Config,
  registry: Registry,
): Promise<BuildResult> {
  const options: PageOptions = { config, registry };
  const sites: { collection: Collection; entries: DocEntry[]; pages: DocPage[]; dir: string }[] = [];
  const problems: BuildProblems[] = [];
  for (const collection of collections) {
    const entries = listCollectionDocs(collection);
    const loaded = await loadPages(entries, options);
    problems.push(...loaded.problems);
    sites.push({ collection, entries, pages: loaded.pages, dir: join(outBase, collection.name) });
  }
  // The index's Theme (the config's) is checked too; Docs report their own Themes.
  const themeProblems: Diagnostic[] = [];
  themeWithFallback([config.theme], themeProblems);
  problems.push(...errorsOf("config", themeProblems));
  if (problems.length > 0) return { ok: false, problems };
  for (const site of sites) assertReplaceable(site.dir);

  const written: string[] = [];
  for (const site of sites) written.push(...(await writeSite(site.collection, site.entries, site.pages, site.dir, options)));
  return { ok: true, written };
}

/**
 * A shared asset's URL before its name is known: `\uE004<path from the site root>\uE005`, replaced with the
 * content-hashed path once every asset is final (private-use characters, so Doc text can't collide).
 */
const ASSET_SLOT = /\uE004([^\uE005]+)\uE005/g;
const assetSlot = (path: string) => `\uE004${path}\uE005`;

/** `dir/name.ext` → `dir/name.<first 8 hex of the content's SHA-256>.ext`. */
function hashedPath(path: string, data: string | Uint8Array): string {
  const hash = new Bun.CryptoHasher("sha256").update(data).digest("hex").slice(0, 8);
  return path.replace(/(\.[^./]+)?$/, (ext) => `.${hash}${ext}`);
}

async function writeSite(
  collection: Collection,
  entries: DocEntry[],
  pages: DocPage[],
  dir: string,
  options: PageOptions,
): Promise<string[]> {
  /** Pages, at their final paths; shared assets wait in `assets` until their content (and so their name) is final. */
  const files = new Map<string, string>();
  const assets = new Map<string, string>();
  const copies = new Map<string, string>();
  const themes = new Map<string, ResolvedTheme>();
  const docFonts = new Set<FontFile>();
  const styled = new Set<string>();
  const scripted = new Set<string>();

  const linked = (rel: string, theme: ResolvedTheme, fonts: boolean): LinkedAssets => {
    themes.set(theme.name, theme);
    const up = "../".repeat(rel.split("/").length - 1);
    return {
      theme: up + assetSlot(`assets/themes/${theme.name}.css`),
      fonts: fonts ? up + assetSlot("assets/fonts.css") : undefined,
      shared: up + assetSlot("assets/shared.css"),
      components(names) {
        for (const name of names) styled.add(name);
        return up + assetSlot("assets/components.css");
      },
      client(name) {
        scripted.add(name);
        return up + assetSlot(`assets/components/${name}.js`);
      },
    };
  };

  const navDocs: NavDoc[] = pages.map((page, i) => ({ rel: entries[i]!.rel, url: urlPath(htmlPath(entries[i]!.rel)), title: page.input.title, order: page.doc.meta.order }));
  const sections = siteSections(navDocs);
  const order = sections.flatMap((s) => s.docs);
  const switchable = siteThemes();
  for (const theme of switchable) themes.set(theme.name, theme);
  /** The site chrome for the page at `rel`, the Doc `current` (none for the index). */
  const site = (rel: string, current?: string): SiteChrome => {
    const up = "../".repeat(rel.split("/").length - 1);
    const link = (d: NavDoc) => ({ title: d.title, href: up + d.url });
    const at = current === undefined ? -1 : order.findIndex((d) => d.rel === current);
    const next = current === undefined ? order[0] : order[at + 1];
    return {
      name: collection.name === "project" ? options.config.project.name : collection.name,
      home: `${up}index.html`,
      root: up,
      sections: sections.map((s) => ({ title: s.title, items: s.docs.map((d) => ({ ...link(d), current: d.rel === current })) })),
      prev: at > 0 ? link(order[at - 1]!) : undefined,
      next: next ? link(next) : undefined,
      themes: switchable.map((t) => ({ name: t.name, href: up + assetSlot(`assets/themes/${t.name}.css`) })),
      search: up + assetSlot("assets/search.js"),
      script: up + assetSlot("assets/site.js"),
    };
  };

  pages.forEach((page, i) => {
    const entry = entries[i]!;
    const rel = htmlPath(entry.rel);
    const fonts = familyFontFiles(page.doc.fonts);
    for (const f of fonts) docFonts.add(f);
    const content = rewriteRefs(page.input.content, entry.path, {
      // Docs of this Collection are pages of the site; others are not, so their links become plain text.
      doc: (target, link, suffix) => (isInside(collection.path, target) ? htmlPath(link) + suffix : undefined),
      asset: (target, link, suffix) => {
        if (!isInside(collection.path, target)) return dataUrl(target);
        copies.set(relative(collection.path, target).split(sep).join("/"), target);
        return link + suffix;
      },
    });
    files.set(rel, renderPage({ ...page.input, content, problems: undefined, linked: linked(rel, page.theme, fonts.length > 0), site: site(rel, entry.rel) }));
  });

  const index = indexPage(
    options,
    indexCollections({ ...options.config, collections: [collection] }, options.registry),
    (d) => urlPath(htmlPath(d.rel)),
  );
  files.set("index.html", renderPage({ ...index.input, problems: undefined, linked: linked("index.html", index.theme, false), site: site("index.html") }));
  // Search reads titles, headings and text; a script rather than JSON so it also loads from file://.
  const search = pages.map((page, i) => ({
    t: page.input.title,
    u: navDocs[i]!.url,
    h: (page.input.headings ?? []).map((h) => [h.text, h.id]),
    x: plainText(page.input.content).slice(0, 20_000),
  }));
  assets.set("assets/search.js", `window.__adhdSearch=${JSON.stringify(search)};\n`);
  assets.set("assets/site.js", SITE_CLIENT);

  // Stylesheets link fonts by path from the site root, climbing out of their own folder.
  const fontSlot = (up: string) => (f: FontFile) => up + assetSlot(`assets/fonts/${f.slug}/${f.name}`);
  const fonts = new Set(docFonts);
  assets.set("assets/shared.css", SHARED_CSS);
  for (const theme of themes.values()) {
    for (const f of themeFontFiles(theme)) fonts.add(f);
    assets.set(`assets/themes/${theme.name}.css`, themeStylesheet(theme, fontSlot("../../")));
  }
  if (docFonts.size > 0) assets.set("assets/fonts.css", fontFaceCss([...docFonts], fontSlot("../")));
  // One stylesheet for every Component style the site uses; client scripts stay per Component, loaded where used.
  if (styled.size > 0) assets.set("assets/components.css", [...styled].sort().map((name) => `/* ${name} */\n${options.registry.get(name)!.style}\n`).join(""));
  for (const name of scripted) assets.set(`assets/components/${name}.js`, options.registry.get(name)!.client!);

  const texts = [...files.values(), ...assets.values()].map((text) => text.replace(ASSET_SLOT, ""));
  const subsets = await subsetFonts(fonts, glyphText(texts), weightRanges(themes.values()));

  // Name every asset by its content: fonts first, since their names are in the stylesheets that link them.
  const names = new Map<string, string>();
  const output = new Map<string, string | Uint8Array>();
  const resolveSlots = (text: string) => text.replace(ASSET_SLOT, (_, path: string) => urlPath(names.get(path)!));
  for (const [f, bytes] of subsets) {
    const path = `assets/fonts/${f.slug}/${f.name}`;
    names.set(path, hashedPath(path, bytes));
    output.set(names.get(path)!, bytes);
  }
  for (const [path, text] of assets) {
    const final = resolveSlots(text);
    names.set(path, hashedPath(path, final));
    output.set(names.get(path)!, final);
  }
  for (const [rel, text] of files) output.set(rel, resolveSlots(text));

  rmSync(dir, { recursive: true, force: true });
  const written: string[] = [];
  const write = (rel: string, data: string | Uint8Array) => {
    const path = join(dir, ...rel.split("/"));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    written.push(path);
  };
  for (const [rel, data] of output) write(rel, data);
  for (const [rel, src] of copies) {
    const path = join(dir, ...rel.split("/"));
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(src, path);
    written.push(path);
  }
  writeFileSync(join(dir, MARKER), "Written by adhd build; rebuilding replaces this folder.\n");
  return written;
}
