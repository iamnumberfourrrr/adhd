import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { checkSource } from "./check.ts";
import { renderPage } from "./chrome/page.ts";
import type { Registry } from "./component.ts";
import { applyDocOverrides, type Config } from "./config.ts";
import { describeProps } from "./describe.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { prepareDoc } from "./doc/render.ts";
import { html, raw } from "./html.ts";
import { GALLERY_ROUTE, type PageOptions, themeStylesheet, themeWithFallback } from "./pages.ts";
import type { Mode } from "./theme/compile.ts";
import { listThemes } from "./theme/compile.ts";
import { familyFontFiles, fontFaceCss } from "./theme/fonts.ts";

/** Serve route that renders playground source: POST `{ source, theme?, mode? }`, answers `{ page, diagnostics }`. */
export const RENDER_ROUTE = "/__adhd/render";

const CLIENT = readFileSync(join(import.meta.dirname, "playground.client.js"), "utf8");
const DEFAULT_COMPONENT = "callout";

export const RenderRequest = z
  .object({
    source: z.string().max(200_000),
    theme: z.string().min(1).optional(),
    mode: z.enum(["light", "dark"]).optional(),
  })
  .strict();

export interface Preview {
  /** A complete Page: the source rendered with Theme, fonts, Component styles and scripts, no Chrome. */
  page: string;
  diagnostics: Diagnostic[];
}

/**
 * Render playground source the way `serve` renders a Doc, without Chrome, so the preview shows exactly what a
 * Page would. `theme` wins over the source's frontmatter, like the Theme switcher everywhere else.
 */
export async function renderPreview(
  source: string,
  options: { config: Config; registry: Registry; theme?: string; mode?: Mode },
): Promise<Preview> {
  const { config, registry } = options;
  await prepareDoc(source, { registry, diagrams: config.diagrams });
  const { doc, diagnostics } = checkSource(source, { registry, diagrams: config.diagrams });
  const effective = applyDocOverrides(config, doc.meta);
  const theme = themeWithFallback([options.theme, effective.theme, config.theme], diagnostics);
  const page = renderPage({
    title: "Preview",
    content: (doc.titleHtml ?? "") + doc.html,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    fontCss: fontFaceCss(familyFontFiles(doc.fonts)),
    mode: options.mode,
    chrome: { header: false, toc: { enabled: false, minHeadings: 0 }, toggles: false, textWidth: effective.chrome.textWidth, mode: effective.chrome.mode, themes: [], credit: false },
    registry,
    used: doc.used,
  });
  return { page, diagnostics };
}

/** What the client needs to know about each Component: its example and props, for the picker and reference. */
function catalog(registry: Registry) {
  return [...registry.values()]
    .map(({ def }) => ({
      name: def.name,
      useWhen: def.useWhen,
      example: def.example,
      props: describeProps(def.props).map((p) => ({ ...p, default: p.default === undefined ? undefined : String(p.default) })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** JSON safe to place inside a `<script>` element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/**
 * The playground: pick a Component, edit its markup, and see it render live under the Theme and Mode chosen in
 * the Chrome. The first preview is rendered here so the Page shows it before any script runs.
 */
export async function renderPlaygroundPage(options: PageOptions, initial?: string): Promise<string> {
  const { config, registry, preview } = options;
  const components = catalog(registry);
  const selected = components.find((c) => c.name === initial) ?? components.find((c) => c.name === DEFAULT_COMPONENT)!;
  const diagnostics: Diagnostic[] = [];
  const theme = themeWithFallback([preview?.theme, config.theme], diagnostics);
  const first = await renderPreview(selected.example, { config, registry, theme: theme.name, mode: preview?.mode });

  const content = html`<div class="adhd-play">
<header class="adhd-play-head">
<h1>Playground</h1>
<p class="u-muted">Edit a Component's markup; the preview renders it as a Page would, under the Theme and Mode at the top right. <a href="/">Docs</a> · <a href="${GALLERY_ROUTE}">Gallery</a></p>
</header>
<div class="adhd-play-bar" role="toolbar" aria-label="Playground">
<label class="adhd-play-pick">Component <select class="adhd-toggle" data-play="component">${components.map(
    (c) => html`<option value="${c.name}"${raw(c.name === selected.name ? " selected" : "")}>${c.name}</option>`,
  )}</select></label>
<button type="button" class="adhd-toggle" data-play="reset">Reset to example</button>
<button type="button" class="adhd-toggle" data-play="copy">Copy source</button>
<button type="button" class="adhd-toggle" data-play="share">Copy link</button>
<output class="adhd-play-status" data-play="status" aria-live="polite">${first.diagnostics.length === 0 ? "No problems" : `${first.diagnostics.length} problem${first.diagnostics.length === 1 ? "" : "s"}`}</output>
</div>
<ul class="adhd-play-problems" data-play="problems"${raw(first.diagnostics.length === 0 ? " hidden" : "")}>${first.diagnostics.map(
    (d) => html`<li>${d.line}:${d.col} ${d.message} <span class="u-muted">[${d.code}]</span></li>`,
  )}</ul>
<div class="adhd-play-panes">
<section class="adhd-play-edit" aria-label="Source">
<textarea class="adhd-play-source" data-play="source" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Markdown source">${selected.example}</textarea>
<details class="adhd-play-ref" data-play="ref" open>
<summary>Props of <code data-play="ref-name">x-${selected.name}</code></summary>
<p class="adhd-play-use" data-play="ref-use">${selected.useWhen}</p>
<div data-play="ref-props"></div>
</details>
</section>
<section class="adhd-play-view" aria-label="Preview">
<iframe class="adhd-play-frame" data-play="frame" title="Preview" sandbox="allow-scripts" srcdoc="${first.page}"></iframe>
</section>
</div>
</div>
<script type="application/json" id="adhd-play-data">${raw(scriptJson({ components, render: RENDER_ROUTE }))}</script>`;

  return renderPage({
    title: `Playground · ${config.project.name}`,
    content: content.value,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    mode: preview?.mode,
    themes: preview?.themes ?? listThemes(),
    // Like the Gallery, the playground exists to compare Themes, so its switcher always shows.
    chrome: { header: false, toc: { enabled: false, minHeadings: 0 }, toggles: true, textWidth: "measure", mode: "auto", themes: [], credit: false },
    layout: "app",
    registry,
    used: [],
    problems: diagnostics.length > 0 ? { file: "playground", diagnostics } : undefined,
    // No live reload: a reload mid-edit would only reset the editor's scroll and caret.
    scripts: [CLIENT],
  });
}
