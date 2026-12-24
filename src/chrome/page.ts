import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Registry } from "../component.ts";
import type { ChromeConfig } from "../config.ts";
import { type Diagnostic, formatDiagnostic } from "../diagnostics.ts";
import type { Status } from "../doc/frontmatter.ts";
import type { Heading } from "../doc/render.ts";
import { html, raw, type SafeHtml } from "../html.ts";
import type { Mode } from "../theme/compile.ts";

const DOC_CSS = readFileSync(join(import.meta.dirname, "doc.css"), "utf8");
const BASE_CSS = readFileSync(join(import.meta.dirname, "base.css"), "utf8");
const UTILITIES_CSS = readFileSync(join(import.meta.dirname, "utilities.css"), "utf8");
/** Base and utility styles every Page carries. `doc.css` comes first: base.css overrides its margins for wide content. */
export const SHARED_CSS = `${DOC_CSS}\n${BASE_CSS}\n${UTILITIES_CSS}`;

const STATUS_TONES: Record<Status, string> = {
  draft: "neutral",
  review: "info",
  stable: "success",
  outdated: "warning",
};

/** Serve route returning a Theme's stylesheet (`@font-face` rules plus Tokens): `<prefix><name>.css`. */
export const THEME_CSS_ROUTE = "/__adhd/theme/";

/**
 * Before first paint, applies the reader's stored toggle choice. A forced Mode (serve's `?mode=`) wins over it;
 * an author's `chrome.mode` (marked `data-mode-default`) does not.
 */
const MODE_HEAD_SCRIPT = `(()=>{try{const r=document.documentElement;if(r.dataset.mode&&!r.hasAttribute("data-mode-default"))return;const m=localStorage.getItem("adhd-mode");if(m==="light"||m==="dark")r.dataset.mode=m}catch{}})();`;
const MODE_TOGGLE_SCRIPT = `(()=>{const b=document.querySelector(".adhd-toggle[data-toggle=mode]");if(!b)return;const root=document.documentElement;const effective=()=>root.dataset.mode||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");const label=()=>{b.textContent=effective()==="dark"?"Light":"Dark"};label();b.addEventListener("click",()=>{const next=effective()==="dark"?"light":"dark";root.dataset.mode=next;try{localStorage.setItem("adhd-mode",next)}catch{}const u=new URL(location.href);if(u.searchParams.has("mode")){u.searchParams.set("mode",next);history.replaceState(null,"",u)}label()})})();`;
/** The cookie serve reads for the reader's Theme pick, so every page, typed URL and new tab opens in it. */
export const THEME_COOKIE = "adhd-theme";
/** Theme switcher (serve preview): fetch the chosen Theme's stylesheet and swap it in place; the URL keeps `?theme=` so reloads keep the preview, and the cookie keeps the pick for every other page. */
const THEME_SWITCHER_SCRIPT = `(()=>{const s=document.querySelector(".adhd-toggle[data-toggle=theme]");if(!s)return;const root=document.documentElement;s.addEventListener("change",async()=>{const name=s.value;try{const r=await fetch(${JSON.stringify(THEME_CSS_ROUTE)}+encodeURIComponent(name)+".css");if(!r.ok)throw new Error(await r.text());document.getElementById("adhd-theme").textContent=await r.text();root.dataset.theme=name;document.cookie=${JSON.stringify(`${THEME_COOKIE}=`)}+encodeURIComponent(name)+";path=/;max-age=31536000;samesite=lax";const u=new URL(location.href);u.searchParams.set("theme",name);history.replaceState(null,"",u);document.dispatchEvent(new CustomEvent("adhd:theme",{detail:name}))}catch(e){s.value=root.dataset.theme;alert(String(e.message||e))}})})();`;
/** Makes Doc blocks that scroll sideways (code, wide tables, diagrams) reachable by keyboard, and only those. */
const SCROLL_FOCUS_SCRIPT = `(()=>{const f=()=>{for(const e of document.querySelectorAll(".adhd-doc pre,.adhd-doc div")){const o=getComputedStyle(e).overflowX;if((o==="auto"||o==="scroll")&&e.scrollWidth>e.clientWidth+1)e.tabIndex=0;else if(e.getAttribute("tabindex")==="0")e.removeAttribute("tabindex")}};f();addEventListener("resize",f)})();`;
/**
 * A built site's shared script (linked, not inlined): keyboard scrolling and the Mode toggle, which single-file Pages
 * carry inline, then the phone menu, Theme menu and search.
 */
export const SITE_CLIENT = `${SCROLL_FOCUS_SCRIPT}\n${MODE_TOGGLE_SCRIPT}\n${readFileSync(join(import.meta.dirname, "site.client.js"), "utf8")}`;
/** Before first paint, swaps in the Theme the reader picked on any page of the site (`data-themes` maps names to stylesheets). */
const SITE_THEME_HEAD_SCRIPT = `(()=>{try{const l=document.getElementById("adhd-theme");const m=JSON.parse(l.dataset.themes);const t=localStorage.getItem("adhd-theme");if(t&&m[t]){l.href=m[t];document.documentElement.dataset.theme=t}}catch{}})();`;
/** Before first paint, applies the reader's stored Theme when this single file offers it (`data-themes` lists the names). */
const DOC_THEME_HEAD_SCRIPT = `(()=>{try{const s=document.getElementById("adhd-theme");const t=localStorage.getItem("adhd-theme");if(t&&JSON.parse(s.dataset.themes).includes(t))document.documentElement.dataset.theme=t}catch{}})();`;
/** A single file's Theme menu: every offered Theme's Tokens are already in the page, so picking one only sets `data-theme`. */
const DOC_THEME_SCRIPT = `(()=>{const s=document.querySelector(".adhd-toggle[data-toggle=doc-theme]");if(!s)return;const root=document.documentElement;s.value=root.dataset.theme;s.addEventListener("change",()=>{root.dataset.theme=s.value;try{localStorage.setItem("adhd-theme",s.value)}catch{}document.dispatchEvent(new CustomEvent("adhd:theme",{detail:s.value}))})})();`;

/** Links to one Page of a site, relative to the Page being rendered. */
export interface SiteLink {
  title: string;
  href: string;
}

/** A Collection build's navigation around every Page: top bar, sidebar, Theme menu, search and previous/next links. */
export interface SiteChrome {
  name: string;
  home: string;
  /** The site root relative to this Page (`""`, `"../"`, …): search results link from it. */
  root: string;
  /** A section links its title to its landing page (a folder's `index.md`) when it has one. */
  sections: { title?: string; href?: string; current?: boolean; items: (SiteLink & { current: boolean })[] }[];
  prev?: SiteLink;
  next?: SiteLink;
  /** Every Theme a reader can pick, with its stylesheet's URL (unused in serve's preview, which has its own switcher). */
  themes: { name: string; href: string }[];
  /** URLs of the search index and the site's client script. */
  search: string;
  script: string;
  /** "Edit this page" link (`site.editUrl`). */
  edit?: string;
  /** The site's versions (`adhd build --versions`), each linking to its index; shows the version menu. */
  versions?: { name: string; href: string; current: boolean }[];
}

export interface PageInput {
  /** The `<title>`. */
  title: string;
  /** The header's h1, when it differs from `title` (a Doc's leading `# heading`). */
  heading?: string;
  /** Rendered content HTML. */
  content: string;
  themeName: string;
  /** The Theme's stylesheet: `@font-face` rules and Token custom properties (ignored when `linked` is set). */
  themeCss: string;
  /** `@font-face` rules for fonts Components asked for (`ctx.useFont`); kept apart so switching Themes keeps them. */
  fontCss?: string;
  /** Forces a Mode (`data-mode`), over the reader's toggle choice; otherwise `chrome.mode`, the toggle choice or the system setting applies. */
  mode?: Mode;
  /** Every Theme name: shows the Theme switcher next to the Mode toggle (serve preview only; needs `chrome.toggles`). */
  themes?: string[];
  /**
   * Single-file builds with `chrome.themes`: the Themes `themeCss` holds, each scoped to `:root[data-theme="<name>"]`.
   * Shows a Theme menu that switches between them without loading anything.
   */
  themeMenu?: string[];
  chrome: ChromeConfig;
  registry: Registry;
  /** Components used by the content; their styles (and client scripts) are included. */
  used: Iterable<string>;
  headings?: Heading[];
  status?: Status;
  updated?: Date;
  collection?: string;
  /** `check` problems shown above the content. */
  problems?: { file: string; diagnostics: Diagnostic[] };
  /** Extra inline scripts appended to the body (e.g. live reload). */
  scripts?: string[];
  /** Static site: link shared files instead of inlining styles and Component scripts. */
  linked?: LinkedAssets;
  /** `app` gives tools like the playground the full width; Docs keep the reading layout (default). */
  layout?: "doc" | "app";
  /** Site navigation (Collection builds only); replaces the floating toggles with a top bar. */
  site?: SiteChrome;
}

/** URLs (relative to the Page) of a static site's shared files, replacing the inline styles and scripts. */
export interface LinkedAssets {
  /** The Theme's stylesheet, in place of `themeCss`. */
  theme: string;
  /** The stylesheet holding `fontCss`, when the Page has one. */
  fonts?: string;
  /** `SHARED_CSS`. */
  shared: string;
  /** The stylesheet bundling every Component style the site uses; `names` are the styled Components this Page shows. */
  components(names: string[]): string;
  /** A used Component's client script. */
  client(name: string): string;
}

export function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The Status badge shown in the header and the index. */
export function renderStatus(registry: Registry, status: Status): SafeHtml {
  const badge = registry.get("badge");
  if (!badge) return html`<span>${status}</span>`;
  const out = badge.def.render({
    props: { tone: STATUS_TONES[status] },
    children: raw(status),
    ctx: { inline: true, renderMarkdown: () => raw(""), useFont: () => {}, settings: { diagrams: "sketch" } },
  });
  return raw(String(out));
}

export function renderPage(input: PageInput): string {
  const { chrome, registry, site } = input;
  const used = new Set(input.used);
  const showHeader = chrome.header;
  if (showHeader && input.status) used.add("badge");
  const headings = input.headings ?? [];
  const showToc = chrome.toc.enabled && headings.length > 0 && headings.length >= chrome.toc.minHeadings;

  const linked = input.linked;
  const styles: SafeHtml[] = [];
  const clients: SafeHtml[] = [];
  const styled: string[] = [];
  for (const name of [...used].sort()) {
    const comp = registry.get(name);
    if (!comp) continue;
    if (comp.style) styled.push(name);
    // A site links one bundle of every Component style instead (see `LinkedAssets.components`).
    if (comp.style && !linked) styles.push(raw(`/* ${name} */\n${comp.style}\n`));
    if (comp.client) clients.push(linked ? html`<script src="${linked.client(name)}"></script>\n` : html`<script>${raw(comp.client)}</script>\n`);
  }
  const themeMap = site ? JSON.stringify(Object.fromEntries(site.themes.map((t) => [t.name, t.href]))) : undefined;
  const head = linked
    ? html`${linked.fonts ? html`<link rel="stylesheet" href="${linked.fonts}">\n` : null}<link rel="stylesheet" id="adhd-theme" href="${linked.theme}"${themeMap ? html` data-themes="${themeMap}"` : null}>
${site && chrome.toggles ? html`<script>${raw(SITE_THEME_HEAD_SCRIPT)}</script>\n` : null}<link rel="stylesheet" href="${linked.shared}">
${styled.length > 0 ? html`<link rel="stylesheet" href="${linked.components(styled)}">` : null}`
    : html`${input.fontCss ? html`<style>${raw(input.fontCss)}</style>\n` : null}<style id="adhd-theme"${input.themeMenu ? html` data-themes="${JSON.stringify(input.themeMenu)}"` : null}>${raw(input.themeCss)}</style>
${input.themeMenu ? html`<script>${raw(DOC_THEME_HEAD_SCRIPT)}</script>\n` : null}<style>${raw(SHARED_CSS)}</style>
${styles.length > 0 ? html`<style>${styles}</style>` : null}`;

  const header = showHeader
    ? html`<header class="adhd-header">
<div class="adhd-header-meta">${[
        input.collection ? html`<span class="adhd-collection">${input.collection}</span>` : null,
        input.status ? renderStatus(registry, input.status) : null,
        input.updated
          ? html`<span class="adhd-updated">Updated <time datetime="${input.updated.toISOString()}">${formatDate(input.updated)}</time></span>`
          : null,
      ]}</div>
<h1 class="adhd-title">${input.heading ?? input.title}</h1>
</header>`
    : null;

  const toc = showToc
    ? html`<nav class="adhd-toc" aria-label="Contents"><div class="adhd-toc-title">Contents</div><ul>${headings.map(
        (h) => html`<li class="adhd-toc-${h.level}"><a href="#${h.id}">${h.text}</a></li>`,
      )}</ul></nav>`
    : null;

  const problems =
    input.problems && input.problems.diagnostics.length > 0
      ? html`<div class="adhd-error adhd-problems" role="alert"><span class="adhd-error-title">adhd check: ${input.problems.diagnostics.length} problem(s)</span><ul>${input.problems.diagnostics.map(
          (d) => html`<li>${formatDiagnostic(input.problems!.file, d)}</li>`,
        )}</ul></div>`
      : null;

  const modeButton = html`<button type="button" class="adhd-toggle" data-toggle="mode" aria-label="Toggle light or dark mode">Mode</button>`;
  const previewThemes = input.themes
    ? html`<select class="adhd-toggle" data-toggle="theme" aria-label="Preview Theme">${input.themes.map(
        (t) => html`<option value="${t}"${raw(t === input.themeName ? " selected" : "")}>${t}</option>`,
      )}</select>`
    : null;
  const toggles =
    (chrome.toggles || input.themeMenu) && !site
      ? html`<div class="adhd-toggles">${
          input.themeMenu
            ? html`<select class="adhd-toggle" data-toggle="doc-theme" aria-label="Theme">${input.themeMenu.map(
                (t) => html`<option value="${t}"${raw(t === input.themeName ? " selected" : "")}>${t}</option>`,
              )}</select>`
            : null
        }${chrome.toggles ? previewThemes : null}${chrome.toggles ? modeButton : null}</div>`
      : null;

  const siteBar = site
    ? html`<header class="adhd-site-bar">
<button type="button" class="adhd-toggle adhd-site-menu" aria-controls="adhd-site-nav" aria-expanded="false">Menu</button>
<a class="adhd-site-name" href="${site.home}">${site.name}</a>
${
  site.versions
    ? html`<select class="adhd-toggle adhd-site-version" data-toggle="version" aria-label="Version">${site.versions.map(
        (v) => html`<option value="${v.href}"${raw(v.current ? " selected" : "")}>${v.name}</option>`,
      )}</select>`
    : null
}
<div class="adhd-search" data-index="${site.search}" data-root="${site.root}"><input type="search" class="adhd-search-input" placeholder="Search" aria-label="Search the docs" autocomplete="off"><ul class="adhd-search-results" hidden></ul></div>
${
  chrome.toggles
    ? html`<div class="adhd-site-tools">${
        previewThemes ??
        html`<select class="adhd-toggle" data-toggle="site-theme" aria-label="Theme">${site.themes.map(
          (t) => html`<option value="${t.name}" data-href="${t.href}"${raw(t.name === input.themeName ? " selected" : "")}>${t.name}</option>`,
        )}</select>`
      }${modeButton}</div>`
    : null
}
</header>`
    : null;
  const siteNav = site
    ? html`<nav id="adhd-site-nav" class="adhd-site-nav" aria-label="Docs">${site.sections.map(
        (s) => html`<div class="adhd-site-section">${
          s.href
            ? html`<a class="adhd-site-section-title" href="${s.href}"${raw(s.current ? ' aria-current="page"' : "")}>${s.title}</a>`
            : s.title
              ? html`<div class="adhd-site-section-title">${s.title}</div>`
              : null
        }<ul>${s.items.map(
          (i) => html`<li><a href="${i.href}"${raw(i.current ? ' aria-current="page"' : "")}>${i.title}</a></li>`,
        )}</ul></div>`,
      )}</nav>`
    : null;
  const footer =
    site && (site.edit || (input.updated && !showHeader))
      ? html`<footer class="adhd-page-foot">${
          input.updated && !showHeader
            ? html`<span>Updated <time datetime="${input.updated.toISOString()}">${formatDate(input.updated)}</time></span>`
            : null
        }${site.edit ? html`<a href="${site.edit}">Edit this page</a>` : null}</footer>`
      : null;
  const pager =
    site && (site.prev || site.next)
      ? html`<nav class="adhd-pager" aria-label="Previous and next">${
          site.prev ? html`<a class="adhd-pager-prev" href="${site.prev.href}"><span>Previous</span>${site.prev.title}</a>` : null
        }${site.next ? html`<a class="adhd-pager-next" href="${site.next.href}"><span>Next</span>${site.next.title}</a>` : null}</nav>`
      : null;

  // Site Pages get keyboard scrolling and the Mode toggle from the shared site script.
  const scripts = [
    ...(site ? [] : [SCROLL_FOCUS_SCRIPT]),
    ...(chrome.toggles && !site ? [MODE_TOGGLE_SCRIPT] : []),
    ...(chrome.toggles && input.themes ? [THEME_SWITCHER_SCRIPT] : []),
    ...(input.themeMenu && !site ? [DOC_THEME_SCRIPT] : []),
    ...(input.scripts ?? []),
  ];
  const mode = input.mode
    ? html` data-mode="${input.mode}"`
    : chrome.mode !== "auto"
      ? html` data-mode="${chrome.mode}" data-mode-default`
      : null;

  return html`<!doctype html>
<html lang="en" data-theme="${input.themeName}"${mode}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${input.title}</title>
${chrome.toggles ? html`<script>${raw(MODE_HEAD_SCRIPT)}</script>` : null}
${head}
</head>
<body${site ? raw(' class="adhd-site-page"') : null}>
${toggles}${siteBar}
${site ? raw('<div class="adhd-site">') : null}${siteNav}
<div class="adhd-layout${showToc ? (site ? " has-site-toc" : " has-toc") : ""}${chrome.textWidth === "wide" ? " adhd-layout--wide-text" : ""}${input.layout === "app" ? " adhd-layout--app" : ""}">
${header}
${toc}
<main class="adhd-doc">
${problems}
${raw(input.content)}
${footer}
${pager}
${chrome.credit ? raw('<footer class="adhd-credit">Made with <a href="https://github.com/iamnumberfourrrr/adhd">adhd</a></footer>') : null}
</main>
</div>
${site ? raw("</div>") : null}
${clients}${scripts.map((s) => html`<script>${raw(s)}</script>\n`)}${site ? html`<script src="${site.script}"></script>\n` : null}
</body>
</html>
`.value;
}
