import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { checkSource } from "./check.ts";
import { formatDate, renderPage, renderStatus } from "./chrome/page.ts";
import { type DocEntry, listCollectionDocs, updatedAt } from "./collections.ts";
import type { Registry } from "./component.ts";
import { applyDocOverrides, type Config } from "./config.ts";
import type { Diagnostic } from "./diagnostics.ts";
import type { Status } from "./doc/frontmatter.ts";
import { renderDoc } from "./doc/render.ts";
import { html, raw } from "./html.ts";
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

/** Render one Doc to a Page, with its `check` problems shown inline. */
export function renderDocPage(entry: Pick<DocEntry, "path" | "collection">, options: PageOptions): string {
  const { registry } = options;
  const { doc, diagnostics } = checkSource(readFileSync(entry.path, "utf8"), {
    registry,
    docPath: entry.path,
    diagrams: options.config.diagrams,
  });
  const effective = applyDocOverrides(options.config, doc.meta);
  const theme = themeWithFallback([options.preview?.theme, effective.theme, options.config.theme], diagnostics);
  const content = (effective.chrome.header ? "" : (doc.titleHtml ?? "")) + doc.html;
  return renderPage({
    title: doc.title ?? entry.path.split("/").pop()!.replace(/\.md$/i, ""),
    content,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    fontCss: fontFaceCss(familyFontFiles(doc.fonts)),
    mode: options.preview?.mode,
    themes: options.preview?.themes,
    chrome: effective.chrome,
    registry,
    used: doc.used,
    headings: doc.headings,
    status: doc.meta.status,
    updated: updatedAt(entry.path),
    collection: entry.collection,
    problems: { file: relative(process.cwd(), entry.path) || entry.path, diagnostics },
    scripts: options.scripts,
  });
}

export interface IndexItem extends DocEntry {
  title: string;
  status?: Status;
  summary?: string;
  updated: Date;
}

/** Every Doc of every Collection with its index metadata, newest first within each Collection. */
export function indexCollections(config: Config, registry: Registry): { name: string; path: string; docs: IndexItem[] }[] {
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

export function renderIndexPage(options: PageOptions): string {
  const { config, registry } = options;
  const diagnostics: Diagnostic[] = [];
  const theme = themeWithFallback([options.preview?.theme, config.theme], diagnostics);
  const collections = indexCollections(config, registry);
  const content = html`<h1>Docs</h1>
<p class="u-muted">${config.project.name}${options.preview ? html` · <a href="${GALLERY_ROUTE}">Component Gallery</a>` : null}</p>
<input class="adhd-index-filter" type="search" placeholder="Filter by title, summary or path" aria-label="Filter Docs">
${collections.map(
  (c) => html`<section class="adhd-index-collection">
<h2>${c.name} <span class="adhd-index-path">${c.path}</span></h2>
${
  c.docs.length === 0
    ? html`<p class="adhd-index-empty">No Docs yet.</p>`
    : html`<ul class="adhd-index-list">${c.docs.map(
        (d) => html`<li class="adhd-index-item" data-filter="${[d.title, d.summary ?? "", d.rel, d.status ?? ""].join(" ").toLowerCase()}">
<div class="adhd-index-head"><a href="${d.url}">${d.title}</a>${d.status ? renderStatus(registry, d.status) : null}<span class="adhd-index-date">${formatDate(d.updated)}</span></div>
${d.summary ? html`<p class="adhd-index-summary">${d.summary}</p>` : null}
<div class="adhd-index-path">${d.rel}</div>
</li>`,
      )}</ul>`
}
</section>`,
)}`;
  return renderPage({
    title: `adhd · ${config.project.name}`,
    content: content.value,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    mode: options.preview?.mode,
    themes: options.preview?.themes,
    chrome: { header: false, toc: { enabled: false, minHeadings: 0 }, toggles: config.chrome.toggles },
    registry,
    used: ["badge"],
    problems: diagnostics.length > 0 ? { file: "config", diagnostics } : undefined,
    scripts: [FILTER_SCRIPT, ...(options.scripts ?? [])],
  });
}
