import { readFileSync } from "node:fs";
import { basename, relative } from "node:path";
import { checkSource } from "./check.ts";
import { formatDate, type PageInput, renderPage, renderStatus, type SiteChrome } from "./chrome/page.ts";
import { type DocEntry, docUrl, listCollectionDocs, updatedAt } from "./collections.ts";
import type { Registry } from "./component.ts";
import { applyDocOverrides, type Collection, type Config } from "./config.ts";
import type { Diagnostic } from "./diagnostics.ts";
import type { Status } from "./doc/frontmatter.ts";
import { type RenderedDoc, renderDoc } from "./doc/render.ts";
import { html, raw } from "./html.ts";
import { editLink, searchScript, siteLinks, siteNav } from "./site.ts";
import { compileThemeCss, loadTheme, type Mode, type ResolvedTheme, ThemeError } from "./theme/compile.ts";
import { type FontFile, familyFontFiles, fontFaceCss, serveFontUrl, themeFontFiles } from "./theme/fonts.ts";

/** Serve-only preview state: the Theme switcher, `?theme=` / `?mode=` overrides and the Gallery link. */
export interface Preview {
  /** Every Theme name, for the switcher. */
  themes: string[];
  /** Theme chosen in the switcher; wins over frontmatter and config. */
  theme?: string;
  mode?: Mode;
}

export const GALLERY_ROUTE = "/gallery";
export const PLAYGROUND_ROUTE = "/playground";

export interface PageOptions {
  config: Config;
  registry: Registry;
  /** Extra inline scripts (serve adds live reload). */
  scripts?: string[];
  preview?: Preview;
}

/** A Theme's full stylesheet: `@font-face` rules for the bundled fonts it uses, then its Tokens. */
export function themeStylesheet(theme: ResolvedTheme, fontUrl: (file: FontFile) => string = serveFontUrl): string {
  const faces = fontFaceCss(themeFontFiles(theme), fontUrl);
  return `${faces ? `${faces}\n` : ""}${compileThemeCss(theme)}`;
}

/** Load the first Theme in `names` that resolves; problems with earlier ones become diagnostics. */
export function themeWithFallback(names: (string | undefined)[], diagnostics: Diagnostic[]): ResolvedTheme {
  const tried = new Set<string>();
  for (const name of [...names, "familiar", "base"]) {
    if (name === undefined || tried.has(name)) continue;
    tried.add(name);
    try {
      return loadTheme(name);
    } catch (err) {
      if (!(err instanceof ThemeError)) throw err;
      diagnostics.push({ severity: "error", code: "theme", message: err.message, line: 1, col: 1 });
    }
  }
  throw new Error("No usable Theme: even the base Theme failed to load");
}

/** One Doc's Page before assembly: `renderDocPage` renders `input` as is, `adhd build` adjusts it first. */
export interface DocPage {
  input: PageInput;
  doc: RenderedDoc;
  theme: ResolvedTheme;
  /** `check` problems plus Theme loading problems (also shown in `input.problems`). */
  diagnostics: Diagnostic[];
}

export function docPage(entry: { path: string; collection?: string }, options: PageOptions): DocPage {
  const { registry } = options;
  const { doc, diagnostics } = checkSource(readFileSync(entry.path, "utf8"), {
    registry,
    docPath: entry.path,
    diagrams: options.config.diagrams,
  });
  const effective = applyDocOverrides(options.config, doc.meta);
  const theme = themeWithFallback([options.preview?.theme, effective.theme, options.config.theme], diagnostics);
  const content = (effective.chrome.header ? "" : (doc.titleHtml ?? "")) + doc.html;
  const input: PageInput = {
    title: doc.title ?? entry.path.split("/").pop()!.replace(/\.md$/i, ""),
    heading: doc.heading,
    content,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    fontCss: fontFaceCss(familyFontFiles(doc.fonts)),
    mode: options.preview?.mode,
    themes: options.preview?.themes,
    chrome: options.preview ? { ...effective.chrome, credit: false } : effective.chrome,
    registry,
    used: doc.used,
    headings: doc.headings,
    status: doc.meta.status,
    updated: updatedAt(entry.path),
    collection: entry.collection,
    problems: { file: relative(process.cwd(), entry.path) || entry.path, diagnostics },
    scripts: options.scripts,
  };
  return { input, doc, theme, diagnostics };
}

/** Render one Doc to a Page, with its `check` problems shown inline, in `site` chrome when given. */
export function renderDocPage(entry: Pick<DocEntry, "path" | "collection">, options: PageOptions, site?: SiteChrome): string {
  return renderPage({ ...docPage(entry, options).input, site });
}

export interface IndexItem extends DocEntry {
  title: string;
  status?: Status;
  summary?: string;
  updated: Date;
}

/** Every Doc of every Collection with its index metadata, newest first within each Collection. */
export function indexCollections(config: Config, registry: Registry): IndexCollection[] {
  return config.collections.map((c) => ({
    name: c.name,
    path: c.path,
    docs: listCollectionDocs(c)
      .map((entry) => {
        const doc = renderDoc(readFileSync(entry.path, "utf8"), { registry, docPath: entry.path });
        return {
          ...entry,
          title: doc.title ?? entry.rel.replace(/\.md$/i, ""),
          status: doc.meta.status,
          summary: doc.summary,
          updated: updatedAt(entry.path),
        };
      })
      .sort((a, b) => b.updated.getTime() - a.updated.getTime()),
  }));
}

const FILTER_SCRIPT = `(()=>{const input=document.querySelector(".adhd-index-filter");if(!input)return;input.addEventListener("input",()=>{const q=input.value.trim().toLowerCase();for(const li of document.querySelectorAll(".adhd-index-item"))li.hidden=q!==""&&!li.dataset.filter.includes(q);for(const s of document.querySelectorAll(".adhd-index-collection"))s.hidden=q!==""&&!s.querySelector(".adhd-index-item:not([hidden])")})})();`;

export interface IndexCollection {
  name: string;
  path: string;
  docs: IndexItem[];
}

/**
 * The index Page: Docs grouped by Collection, with a filter. `href` maps a Doc to its link (serve URL by default);
 * Collection paths and the Gallery link show only in serve's preview.
 */
export function indexPage(
  options: PageOptions,
  collections: IndexCollection[] = indexCollections(options.config, options.registry),
  href: (doc: IndexItem) => string = (d) => d.url,
): { input: PageInput; theme: ResolvedTheme; diagnostics: Diagnostic[] } {
  const { config, registry } = options;
  const diagnostics: Diagnostic[] = [];
  const theme = themeWithFallback([options.preview?.theme, config.theme], diagnostics);
  const content = html`<h1>Docs</h1>
<p class="u-muted">${config.project.name}${options.preview ? html` · <a href="${GALLERY_ROUTE}">Component Gallery</a> · <a href="${PLAYGROUND_ROUTE}">Playground</a>` : null}</p>
<input class="adhd-index-filter" type="search" placeholder="Filter by title, summary or path" aria-label="Filter Docs">
${collections.map(
  (c) => html`<section class="adhd-index-collection">
<h2>${c.name}${options.preview ? html` <span class="adhd-index-path">${c.path}</span>` : null}</h2>
${
  c.docs.length === 0
    ? html`<p class="adhd-index-empty">No Docs yet.</p>`
    : html`<ul class="adhd-index-list">${c.docs.map(
        (d) => html`<li class="adhd-index-item" data-filter="${[d.title, d.summary ?? "", d.rel, d.status ?? ""].join(" ").toLowerCase()}">
<div class="adhd-index-head"><a href="${href(d)}">${d.title}</a>${d.status ? renderStatus(registry, d.status) : null}<span class="adhd-index-date">${formatDate(d.updated)}</span></div>
${d.summary ? html`<p class="adhd-index-summary">${d.summary}</p>` : null}
<div class="adhd-index-path">${d.rel}</div>
</li>`,
      )}</ul>`
}
</section>`,
)}`;
  const input: PageInput = {
    title: `adhd · ${config.project.name}`,
    content: content.value,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    mode: options.preview?.mode,
    themes: options.preview?.themes,
    chrome: { header: false, toc: { enabled: false, minHeadings: 0 }, toggles: config.chrome.toggles, textWidth: config.chrome.textWidth, mode: config.chrome.mode, themes: [], credit: config.chrome.credit && !options.preview },
    registry,
    used: ["badge"],
    problems: diagnostics.length > 0 ? { file: "config", diagnostics } : undefined,
    scripts: [FILTER_SCRIPT, ...(options.scripts ?? [])],
  };
  return { input, theme, diagnostics };
}

export function renderIndexPage(options: PageOptions): string {
  return renderPage(indexPage(options).input);
}

/** Serve routes of a Collection's site chrome: the site client script, and `<prefix><collection>.js` for its search index. */
export const SITE_SCRIPT_ROUTE = "/__adhd/site.js";
export const SEARCH_ROUTE = "/__adhd/search/";

/** Every Doc of a Collection rendered (without `prepare`) for its navigation, titled as its Page is. */
function collectionDocs(collection: Collection, registry: Registry): { entry: DocEntry; doc: RenderedDoc; title: string }[] {
  return listCollectionDocs(collection).map((entry) => {
    const doc = renderDoc(readFileSync(entry.path, "utf8"), { registry, docPath: entry.path });
    return { entry, doc, title: doc.title ?? basename(entry.path).replace(/\.md$/i, "") };
  });
}

/**
 * Serve's site chrome for the Doc at `current` (a path in `collection`): the sidebar, previous/next, search and edit
 * link of its built site, with serve URLs. `query` (`?theme=…`) is kept on the links so the preview stays.
 */
export function serveSite(collection: Collection, current: Pick<DocEntry, "rel" | "path">, options: PageOptions, query = ""): SiteChrome {
  const { config } = options;
  const nav = siteNav(collectionDocs(collection, options.registry).map(({ entry, doc, title }) => ({ rel: entry.rel, title, order: doc.meta.order })));
  return {
    name: collection.name === "project" ? config.project.name : collection.name,
    home: `/${query}`,
    root: "",
    ...siteLinks(nav, current.rel, (d) => docUrl(collection.name, d.rel) + query),
    // Serve's own Theme switcher stands in for the reader's Theme menu.
    themes: [],
    search: `${SEARCH_ROUTE}${encodeURIComponent(collection.name)}.js`,
    script: SITE_SCRIPT_ROUTE,
    edit: editLink(config.site.editUrl, config.project.root, current.path),
  };
}

/** The search index script of a Collection, with serve URLs. */
export function serveSearch(collection: Collection, registry: Registry): string {
  return searchScript(
    collectionDocs(collection, registry).map(({ entry, doc, title }) => ({ title, url: entry.url, headings: doc.headings, html: doc.html })),
  );
}
