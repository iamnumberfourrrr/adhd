import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import MarkdownIt from "markdown-it";
import { splitFrontmatter } from "../doc/frontmatter.ts";
import { escapeHtml } from "../html.ts";
import { mimeType } from "../runtime.ts";

const { unescapeAll } = new MarkdownIt().utils;

const LINK = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a\s*>/gi;
const TAG = /<([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const URL_ATTR = /(\s(href|src|poster)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;

/** How a built Page treats what a Doc references by relative path. */
export interface RefPolicy {
  /**
   * A link to another Doc (`target` is its absolute path, `link` the href's path part as written, `suffix` its
   * `?query#anchor`): the new href, or `undefined` to turn the link into plain text naming the Doc.
   */
  doc(target: string, link: string, suffix: string): string | undefined;
  /** A local file the Page links to or embeds (`target` is its absolute path): the URL to use instead. */
  asset(target: string, link: string, suffix: string): string;
}

/** A local file as a `data:` URL. */
export function dataUrl(path: string): string {
  const type = mimeType(path).replace(/;.*$/, "") || "application/octet-stream";
  return `data:${type};base64,${readFileSync(path).toString("base64")}`;
}

/** Title of a Doc on disk: frontmatter `title`, else its leading `# heading`, else the file name. */
function docTitle(path: string): string {
  const { meta, body } = splitFrontmatter(readFileSync(path, "utf8"));
  return meta.title ?? /^#[ \t]+(.+?)[ \t#]*$/m.exec(body)?.[1] ?? basename(path, ".md");
}

/** A relative reference to a local file: its absolute path and the parts of the href. */
function localTarget(href: string, docDir: string): { target: string; link: string; suffix: string } | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/") || href === "") return undefined;
  const cut = href.search(/[?#]/);
  const link = cut < 0 ? href : href.slice(0, cut);
  if (link === "") return undefined;
  let decoded = link;
  try {
    decoded = decodeURIComponent(link);
  } catch {}
  const target = resolve(docDir, decoded);
  if (!existsSync(target) || !statSync(target).isFile()) return undefined;
  return { target, link, suffix: cut < 0 ? "" : href.slice(cut) };
}

/**
 * Rewrite the relative references in a Doc's rendered HTML for a built Page: links to other Docs and local files
 * (`href`, `src`, `poster`) go through `policy`. Code is escaped in rendered HTML, so only real tags match.
 */
export function rewriteRefs(content: string, docPath: string, policy: RefPolicy): string {
  const docDir = dirname(docPath);
  const withLinks = content.replace(LINK, (whole, attrs: string, inner: string) => {
    const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const ref = href ? localTarget(unescapeAll(href[1] ?? href[2]!), docDir) : undefined;
    if (!ref || !ref.target.toLowerCase().endsWith(".md")) return whole;
    const next = policy.doc(ref.target, ref.link, ref.suffix);
    if (next !== undefined) return `<a${attrs.replace(href![0], ` href="${escapeHtml(next)}"`)}>${inner}</a>`;
    const title = docTitle(ref.target);
    return `<span title="${escapeHtml(`Separate Doc: ${ref.link} (not part of this file)`)}">${inner}<span class="u-muted u-small"> (see the Doc “${escapeHtml(title)}”)</span></span>`;
  });
  return withLinks.replace(TAG, (tag: string, name: string, attrs: string) => {
    const next = attrs.replace(URL_ATTR, (attr, lead: string, _name: string, dq?: string, sq?: string) => {
      const ref = localTarget(unescapeAll(dq ?? sq!), docDir);
      if (!ref || ref.target.toLowerCase().endsWith(".md")) return attr;
      return `${lead}"${escapeHtml(policy.asset(ref.target, ref.link, ref.suffix))}"`;
    });
    return next === attrs ? tag : `<${name}${next}>`;
  });
}
