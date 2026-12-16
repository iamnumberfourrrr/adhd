import { renderPage } from "./chrome/page.ts";
import type { ConfigScope } from "./config.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { renderDoc } from "./doc/render.ts";
import { html, raw } from "./html.ts";
import { PLAYGROUND_ROUTE, type PageOptions, themeStylesheet, themeWithFallback } from "./pages.ts";
import { listThemes } from "./theme/compile.ts";
import { familyFontFiles, fontFaceCss } from "./theme/fonts.ts";

/** Serve route that pins a Theme: POST `{ theme, scope }`, answers `{ file }`. */
export const PIN_ROUTE = "/__adhd/pin";

const PIN_SCRIPT = `(()=>{const f=document.querySelector("form.adhd-pin");if(!f)return;const root=document.documentElement;const name=f.querySelector(".adhd-pin-theme");const out=f.querySelector(".adhd-pin-status");document.addEventListener("adhd:theme",(e)=>{name.textContent=e.detail;out.textContent=""});f.addEventListener("submit",async(e)=>{e.preventDefault();const theme=root.dataset.theme;const scope=new FormData(f).get("scope");out.textContent="Pinning…";try{const r=await fetch(${JSON.stringify(PIN_ROUTE)},{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({theme,scope})});const body=await r.json();if(!r.ok)throw new Error(body.error);out.textContent="Pinned "+theme+" in "+body.file}catch(err){out.textContent="Pin failed: "+(err.message||err)}})})();`;

/**
 * Every registered Component's `example`, rendered under the chosen Theme and Mode, with the Theme
 * switcher and a form that pins the previewed Theme to the global or project config (`pinFiles`).
 */
export function renderGalleryPage(options: PageOptions, pinFiles: Record<ConfigScope, string>): string {
  const { config, registry, preview } = options;
  const diagnostics: Diagnostic[] = [];
  const theme = themeWithFallback([preview?.theme, config.theme], diagnostics);
  const used = new Set<string>();
  const fonts = new Set<string>();
  const items = [...registry.values()]
    .map((c) => c.def)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((def) => {
      const doc = renderDoc(def.example, { registry, diagrams: config.diagrams });
      for (const name of doc.used) used.add(name);
      for (const family of doc.fonts) fonts.add(family);
      for (const d of doc.diagnostics) diagnostics.push({ ...d, message: `${def.name} example: ${d.message}` });
      return html`<section class="adhd-gallery-item" id="component-${def.name}">
<h2><code>x-${def.name}</code> <a class="adhd-gallery-try" href="${PLAYGROUND_ROUTE}?component=${def.name}">Try it</a></h2>
<p class="adhd-gallery-use">${def.useWhen}</p>
<div class="adhd-gallery-example">${raw(doc.html)}</div>
<details class="adhd-gallery-source"><summary>Source</summary><pre><code>${def.example}</code></pre></details>
</section>`;
    });

  const content = html`<h1>Component Gallery</h1>
<p class="u-muted">Every Component once, under the Theme and Mode picked at the top right. <a href="/">Back to Docs</a></p>
<form class="adhd-pin">
<span>Pin <strong class="adhd-pin-theme">${theme.name}</strong> as the default Theme for</span>
<label><input type="radio" name="scope" value="project" checked> this project <code>${pinFiles.project}</code></label>
<label><input type="radio" name="scope" value="global"> every project <code>${pinFiles.global}</code></label>
<button type="submit" class="adhd-toggle">Pin</button>
<output class="adhd-pin-status" aria-live="polite"></output>
</form>
<nav class="adhd-gallery-nav" aria-label="Components">${[...registry.keys()]
    .sort()
    .map((name) => html`<a href="#component-${name}">${name}</a>`)}</nav>
${items}`;

  return renderPage({
    title: `Gallery · ${config.project.name}`,
    content: content.value,
    themeName: theme.name,
    themeCss: themeStylesheet(theme),
    fontCss: fontFaceCss(familyFontFiles(fonts)),
    mode: preview?.mode,
    themes: preview?.themes ?? listThemes(),
    // The switcher is the point of the Gallery, so it shows even when `chrome.toggles` is off.
    chrome: { header: false, toc: { enabled: false, minHeadings: 0 }, toggles: true, textWidth: config.chrome.textWidth, mode: config.chrome.mode, themes: [], credit: false },
    registry,
    used,
    problems: diagnostics.length > 0 ? { file: "gallery", diagnostics } : undefined,
    scripts: [PIN_SCRIPT, ...(options.scripts ?? [])],
  });
}
