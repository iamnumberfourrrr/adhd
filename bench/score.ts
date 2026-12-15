#!/usr/bin/env bun
/**
 * Stage 2: score every saved doc with the same checks, whatever made it. adhd Docs are built to
 * HTML first (zero model tokens), with the session's own ADHD_HOME so a Theme the agent wrote counts.
 * Writes score/metrics.json, score/doc.txt and score/shots/*.png next to each session, and
 * score-<task>/ for each doc of a rebrand session. Docs already scored are skipped unless --rescore.
 *
 *   bun bench/score.ts [--run <id>] [--rescore]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Browser, type BrowserContext, type Page } from "puppeteer-core";
import { bench, CHROME, docPath, groupDir, groups, jobs, pool, ROOT, readJson, rebrandDoc, runDir, STAGES, stageDir, writeJson } from "./lib.ts";

const run = runDir();
const AXE = readFileSync(Bun.resolveSync("axe-core/axe.min.js", ROOT), "utf8");

/** The axe-core script injected into each page. */
declare global {
  interface Window {
    axe: { run(context: Document, options: object): Promise<{ violations: { id: string; impact: string; nodes: unknown[] }[] }> };
  }
}

export interface Metrics {
  source: { chars: number; stylingChars: number; cdnLoads: number };
  errors: string[];
  failedRequests: string[];
  brokenAnchors: string[];
  brokenImages: number;
  diagramErrors: number;
  diagrams: number;
  words: number;
  mobileOverflow: boolean;
  axe: { id: string; impact: string; nodes: number }[];
  fingerprint: Record<string, string>;
  bgLuminance: { light: number; dark: number };
  serif: boolean;
}

/** A doc that could not be scored, counted as broken: `adhd build` refused it (check errors), or its page hung. */
export interface Failure {
  failure: "build" | "page";
  error: string;
  source: Metrics["source"];
}

export type Score = Metrics | Failure;

/** Characters spent on presentation in the authored file: style blocks and attributes, inline SVG, stylesheet links. */
function sourceMetrics(src: string): Metrics["source"] {
  const patterns = [/<style[\s\S]*?<\/style>/gi, /\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, /<svg[\s\S]*?<\/svg>/gi, /<link[^>]+rel=["']?stylesheet[^>]*>/gi];
  const stylingChars = patterns.reduce((sum, p) => sum + [...src.matchAll(p)].reduce((s, m) => s + m[0].length, 0), 0);
  const cdnLoads = [...src.matchAll(/<(?:script|link)[^>]+(?:src|href)=["']https?:\/\//gi)].length + [...src.matchAll(/import[^;]*?["']https?:\/\//g)].length;
  return { chars: src.length, stylingChars, cdnLoads };
}

function luminance(rgb: string): number {
  const [r = 255, g = 255, b = 255] = (rgb.match(/[\d.]+/g) ?? []).map(Number);
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const SERIF = /serif|georgia|times|literata|newsreader|merriweather|charter|palatino|garamond|cambria|lora|crimson|iowan|baskerville|bodoni|caslon|playfair|fraunces|spectral|vollkorn|libre caslon|source serif|pt serif|noto serif|ibm plex serif/i;

async function open(ctx: BrowserContext, url: string, width: number, height: number, scheme: "light" | "dark", errors?: string[], failed?: string[]): Promise<Page> {
  const page = await ctx.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  page.on("console", (m) => {
    if (m.type() === "error") errors?.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors?.push(String(e).slice(0, 300)));
  page.on("requestfailed", (r) => failed?.push(r.url()));
  await page.goto(url, { waitUntil: "networkidle0", timeout: 45_000 }).catch((e: Error) => errors?.push(`load: ${e.message}`));
  await Bun.sleep(1500);
  return page;
}

/** Inspect the page: the longest paragraph's styles (the running text), the page background, diagrams, anchors. */
const inspect = () => {
  const text = document.body.innerText;
  const ids = new Set([...document.querySelectorAll("[id]")].map((e) => e.id));
  const brokenAnchors = [...document.querySelectorAll('a[href^="#"]')]
    .map((a) => decodeURIComponent((a.getAttribute("href") ?? "").slice(1)))
    .filter((h) => h && !ids.has(h));
  const brokenImages = [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length;
  // A Mermaid container that never got its SVG; an SVG that itself carries the class is a rendered diagram.
  const diagramErrors =
    (text.match(/Syntax error in text|Parse error on line/g) ?? []).length +
    [...document.querySelectorAll(".mermaid")].filter((e) => e.tagName.toLowerCase() !== "svg" && !e.querySelector("svg")).length;
  const diagrams = [...document.querySelectorAll("svg")].filter((s) => {
    const r = s.getBoundingClientRect();
    return r.width >= 200 && r.height >= 100;
  }).length;
  const p = [...document.querySelectorAll("p")].reduce<HTMLElement>((best, e) => ((e as HTMLElement).innerText.length > best.innerText.length ? (e as HTMLElement) : best), document.createElement("p"));
  const opaque = (c: string) => c !== "rgba(0, 0, 0, 0)" && c !== "transparent";
  const bg = [document.body, document.documentElement].map((e) => getComputedStyle(e).backgroundColor).find(opaque) ?? "rgb(255, 255, 255)";
  const ps = getComputedStyle(p);
  const h1 = document.querySelector("h1");
  const hs = h1 ? getComputedStyle(h1) : undefined;
  // The colour the page gives a link in running text, read from a probe link in the longest paragraph:
  // some docs have no body links at all, only navigation.
  const probe = document.createElement("a");
  probe.href = "#probe";
  probe.textContent = "probe";
  p.append(probe);
  const linkColor = p.isConnected ? getComputedStyle(probe).color : "";
  probe.remove();
  const h2 = document.querySelector("h2");
  return {
    text,
    brokenAnchors,
    brokenImages,
    diagramErrors,
    diagrams,
    bg,
    fingerprint: {
      font: (ps.fontFamily.split(",")[0] ?? "").replace(/["']/g, "").trim(),
      size: ps.fontSize,
      lineHeight: ps.lineHeight,
      width: `${Math.round(p.getBoundingClientRect().width / 10) * 10}px`,
      textColor: ps.color,
      background: bg,
      headingFont: hs ? (hs.fontFamily.split(",")[0] ?? "").replace(/["']/g, "").trim() : "",
      headingSize: hs?.fontSize ?? "",
      link: linkColor,
      headingColor: h2 ? getComputedStyle(h2).color : "",
    },
  };
};

async function score(browser: Browser, dir: string, docFile: string, stage: string, outName = "score"): Promise<Score | undefined> {
  const ws = join(dir, "ws");
  const doc = join(ws, docFile);
  if (!existsSync(doc)) return undefined;
  const out = join(dir, outName);
  if (!process.argv.includes("--rescore")) {
    const done = readJson<Score>(join(out, "metrics.json"));
    if (done) return done;
  }
  mkdirSync(join(out, "shots"), { recursive: true });
  const source = sourceMetrics(readFileSync(doc, "utf8"));
  let html = doc;
  if (doc.endsWith(".md")) {
    html = join(out, "doc.html");
    const build = Bun.spawnSync(["bun", join(ROOT, "src", "cli", "main.ts"), "build", doc, "--out", html], {
      cwd: ws,
      env: { ...process.env, ADHD_HOME: join(dir, "adhd-home") },
    });
    if (!build.success) {
      const m: Failure = { failure: "build", error: (build.stdout.toString() + build.stderr.toString()).slice(0, 2000), source };
      writeJson(join(out, "metrics.json"), m);
      return m;
    }
  }
  // Each doc gets its own browser context, so a page that hangs is closed with it and scored as broken.
  const ctx = await browser.createBrowserContext();
  let m: Score;
  try {
    m = await measure(ctx, `file://${html}`, out, source, stage);
  } catch (e) {
    m = { failure: "page", error: String(e).slice(0, 500), source };
  } finally {
    await ctx.close().catch(() => undefined);
  }
  writeJson(join(out, "metrics.json"), m);
  return m;
}

async function measure(ctx: BrowserContext, url: string, out: string, source: Metrics["source"], stage: string): Promise<Metrics> {
  const errors: string[] = [];
  const failedRequests: string[] = [];

  const desktop = await open(ctx, url, 1280, 800, "light", errors, failedRequests);
  const light = await desktop.evaluate(inspect);
  writeFileSync(join(out, "doc.txt"), light.text);
  for (const [name, at] of [["desktop-top", 0], ["desktop-mid", 0.35], ["desktop-late", 0.7]] as const) {
    await desktop.evaluate((f) => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), at);
    await Bun.sleep(200);
    await desktop.screenshot({ path: join(out, "shots", `${name}.png`) });
  }
  await desktop.evaluate(() => window.scrollTo(0, 0));
  await desktop.addScriptTag({ content: AXE });
  const axe = await desktop.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
      resultTypes: ["violations"],
    });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  });
  await desktop.close();

  const mobile = await open(ctx, url, 390, 844, "light");
  const mobileOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  await mobile.screenshot({ path: join(out, "shots", "mobile-top.png") });
  await mobile.close();

  const darkPage = await open(ctx, url, 1280, 800, "dark");
  const dark = await darkPage.evaluate(inspect);
  if (stage === "restyle") await darkPage.screenshot({ path: join(out, "shots", "desktop-top-dark.png") });
  await darkPage.close();

  return {
    source,
    errors,
    failedRequests,
    brokenAnchors: light.brokenAnchors,
    brokenImages: light.brokenImages,
    diagramErrors: light.diagramErrors,
    diagrams: light.diagrams,
    words: light.text.split(/\s+/).filter(Boolean).length,
    mobileOverflow,
    axe,
    fingerprint: light.fingerprint,
    bgLuminance: { light: luminance(light.bg), dark: luminance(dark.bg) },
    serif: SERIF.test(light.fingerprint.font ?? "") && !/sans/i.test(light.fingerprint.font ?? ""),
  };
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 60_000 });
try {
  const work = [
    ...jobs().flatMap((job) => STAGES.map((stage) => ({ label: `${job.id} ${stage}`, dir: stageDir(run, job, stage), doc: docPath(job.arm), stage, out: "score" }))),
    ...groups().flatMap((g) =>
      bench.tasks.map((t) => ({ label: `${g.arm}.s${g.seed} rebrand ${t.id}`, dir: join(groupDir(run, g.arm, g.seed), "rebrand"), doc: rebrandDoc(g.arm, t.id), stage: "rebrand", out: `score-${t.id}` })),
    ),
  ];
  await pool(work, bench.concurrency, async (w) => {
    if (!readJson(join(w.dir, "session.json"))) return;
    const m = await score(browser, w.dir, w.doc, w.stage, w.out);
    console.log(`${w.label}: ${!m ? "no doc" : "failure" in m ? `FAILED (${m.failure})` : `${m.words} words, ${m.diagrams} diagrams, ${m.errors.length} errors`}`);
  });
} finally {
  await browser.close();
}
