import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../src/paths.ts";
import { pagesUrl, parseGitHubRemote, pushSite } from "../src/publish.ts";
import { tempDir } from "./helpers.ts";

const MAIN = join(PACKAGE_ROOT, "src", "cli", "main.ts");

const git = (cwd: string, ...args: string[]) => {
  const p = Bun.spawnSync(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  if (p.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${p.stderr.toString()}`);
  return p.stdout.toString().trim();
};

let dir: string;
let project: string;
beforeEach(() => {
  dir = tempDir();
  project = join(dir, "proj");
  mkdirSync(join(project, "docs"), { recursive: true });
  writeFileSync(join(project, "docs", "intro.md"), "# Intro\n\nHello.\n");
  git(project, "init", "-q");
  git(project, "config", "user.name", "Test");
  git(project, "config", "user.email", "test@example.com");
});

const adhd = (...args: string[]) => {
  const p = Bun.spawnSync(["bun", MAIN, "publish", ...args], {
    cwd: project,
    env: { ...process.env, ADHD_HOME: join(dir, "home") },
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};

describe("adhd publish without --yes", () => {
  test("a Collection: prints the build, the gh-pages push and the Pages link, and builds or pushes nothing", () => {
    git(project, "remote", "add", "origin", "git@github.com:Acme/widgets.git");
    const { code, out } = adhd();
    expect(code).toBe(0);
    expect(out).toContain("dry run, nothing done");
    expect(out).toContain("1. Build the project Collection into dist/adhd/project/");
    expect(out).toContain("branch gh-pages of git@github.com:Acme/widgets.git");
    expect(out).toContain("git push git@github.com:Acme/widgets.git HEAD:gh-pages");
    expect(out).toContain("Link: https://acme.github.io/widgets/");
    expect(existsSync(join(project, "dist"))).toBe(false);
    expect(git(project, "branch", "--list")).toBe("");
  });

  test("a Doc: prints the build and the secret gist it would create, and builds nothing", () => {
    const { code, out } = adhd("docs/intro.md");
    expect(code).toBe(0);
    expect(out).toContain("1. Build docs/intro.md into dist/adhd/intro.html");
    expect(out).toContain("2. Create a secret gist from dist/adhd/intro.html: gh gist create");
    expect(existsSync(join(project, "dist"))).toBe(false);
  });

  test("a site needs a GitHub remote", () => {
    const none = adhd("project");
    expect(none.code).toBe(1);
    expect(none.err).toContain('no git remote "origin"');
    git(project, "remote", "add", "origin", "https://gitlab.com/acme/widgets.git");
    const other = adhd("--yes");
    expect(other.code).toBe(1);
    expect(other.err).toContain("is not on GitHub");
    expect(existsSync(join(project, "dist"))).toBe(false);
    expect(adhd("nope").code).toBe(2);
  }, 30_000);
});

describe("GitHub remotes", () => {
  test("https, scp-style and ssh remotes name the repository; a user site has no path", () => {
    for (const url of ["https://github.com/acme/widgets.git", "git@github.com:acme/widgets.git", "ssh://git@github.com/acme/widgets", "https://token@github.com/acme/widgets/"]) {
      expect(parseGitHubRemote(url)).toEqual({ owner: "acme", repo: "widgets" });
    }
    expect(parseGitHubRemote("https://gitlab.com/acme/widgets.git")).toBeUndefined();
    expect(pagesUrl({ owner: "Acme", repo: "widgets" })).toBe("https://acme.github.io/widgets/");
    expect(pagesUrl({ owner: "Acme", repo: "acme.github.io" })).toBe("https://acme.github.io/");
  });
});

describe("pushSite", () => {
  test("the branch becomes exactly the site, keeps its history, and an unchanged site pushes nothing", () => {
    const remote = join(dir, "remote.git");
    git(dir, "init", "-q", "--bare", remote);
    const site = join(dir, "site");
    mkdirSync(join(site, "assets"), { recursive: true });
    writeFileSync(join(site, "index.html"), "one");
    writeFileSync(join(site, "old.html"), "old");
    writeFileSync(join(site, "assets", "_shared.css"), "css");
    writeFileSync(join(site, ".adhd-build"), "marker");

    expect(pushSite(site, remote, "gh-pages", "first", project)).toBe(true);
    const files = (ref: string) => git(remote, "ls-tree", "-r", "--name-only", ref).split("\n").sort();
    expect(files("gh-pages")).toEqual([".nojekyll", "assets/_shared.css", "index.html", "old.html"]);

    rmSync(join(site, "old.html"));
    writeFileSync(join(site, "index.html"), "two");
    expect(pushSite(site, remote, "gh-pages", "second", project)).toBe(true);
    expect(files("gh-pages")).toEqual([".nojekyll", "assets/_shared.css", "index.html"]);
    expect(git(remote, "show", "gh-pages:index.html")).toBe("two");
    expect(git(remote, "log", "--format=%s", "gh-pages").split("\n")).toEqual(["second", "first"]);
    expect(git(remote, "log", "-1", "--format=%an", "gh-pages")).toBe("Test");

    expect(pushSite(site, remote, "gh-pages", "third", project)).toBe(false);
    expect(git(remote, "rev-list", "--count", "gh-pages")).toBe("2");
  }, 30_000);
});
