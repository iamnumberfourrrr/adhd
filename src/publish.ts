/**
 * `adhd publish`: build, then put the result at a link. A Collection's site goes to GitHub Pages through a
 * `gh-pages` branch pushed with git; one Doc goes to a secret gist through the GitHub CLI. `planPublish` only
 * reads local state (config, `git remote get-url`), so a dry run prints the plan without touching the network.
 */
import { cpSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { type BuildResult, buildCollections, buildDoc, MARKER } from "./build/index.ts";
import type { Registry } from "./component.ts";
import type { Collection, Config } from "./config.ts";
import { runSync, which } from "./runtime.ts";

/** A failed step or a missing prerequisite; the CLI prints the message and exits 1. */
export class PublishError extends Error {}

/** The Collection or Doc `target` names (a Collection name or folder, or a `.md` file); `undefined` means `project`. */
export type PublishTarget = { kind: "site"; collection: Collection } | { kind: "doc"; path: string };

export function resolvePublishTarget(target: string | undefined, config: Config, cwd: string): PublishTarget | undefined {
  const name = target ?? "project";
  const named = config.collections.find((c) => c.name === name);
  if (named) return { kind: "site", collection: named };
  if (target === undefined) return undefined;
  const path = resolve(cwd, target);
  if (!existsSync(path)) return undefined;
  const byPath = config.collections.find((c) => resolve(c.path) === path);
  if (byPath) return { kind: "site", collection: byPath };
  return statSync(path).isFile() && path.toLowerCase().endsWith(".md") ? { kind: "doc", path } : undefined;
}

export interface GitHubRepo {
  owner: string;
  repo: string;
}

/** `owner/repo` of a GitHub remote URL (https, `git@github.com:` or `ssh://`), else `undefined`. */
export function parseGitHubRemote(url: string): GitHubRepo | undefined {
  const m = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com(?::\d+)?\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? { owner: m[1]!, repo: m[2]! } : undefined;
}

/** The address GitHub Pages serves a repository's site at. */
export function pagesUrl({ owner, repo }: GitHubRepo): string {
  const host = `${owner.toLowerCase()}.github.io`;
  return repo.toLowerCase() === host ? `https://${host}/` : `https://${host}/${repo}/`;
}

export const PAGES_BRANCH = "gh-pages";

export interface PublishStep {
  /** What the step does, printed in the dry run and as the step starts. */
  say: string;
  run(): Promise<void>;
}

export interface PublishPlan {
  steps: PublishStep[];
  /** Printed after the steps; in a dry run it says where the link will be. */
  link: string;
  /** Prerequisites the run will need that are missing, or manual follow-ups. */
  notes: string[];
}

export interface PublishOptions {
  config: Config;
  registry: Registry;
  /** Git remote that names the GitHub repository. */
  remote: string;
  cwd: string;
  /** Where messages from running steps go. */
  log(line: string): void;
  /** Prints build errors; returns false when the build failed. */
  reportBuild(result: BuildResult, what: string): boolean;
}

const shown = (path: string, cwd: string) => (path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path);

function run(cmd: string[], cwd: string): string {
  const p = runSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  if (p.exitCode !== 0) throw new PublishError(`${cmd.join(" ")} failed: ${p.stderr.toString().trim() || `exit ${p.exitCode}`}`);
  return p.stdout.toString();
}

/** The URL of `remote` in the repository at `cwd`, or `undefined` (no repository, or no such remote). */
function remoteUrl(remote: string, cwd: string): string | undefined {
  const p = runSync(["git", "remote", "get-url", remote], { cwd, stdout: "pipe", stderr: "pipe" });
  return p.exitCode === 0 ? p.stdout.toString().trim() : undefined;
}

/** The steps a publish takes. Reads only local state; nothing runs until a step's `run`. */
export function planPublish(target: PublishTarget, options: PublishOptions): PublishPlan {
  const { config, registry, cwd } = options;
  const gh = which("gh");
  if (target.kind === "doc") {
    const file = join(config.build.out, `${basename(target.path).replace(/\.md$/i, "")}.html`);
    let gistUrl = "";
    return {
      steps: [
        {
          say: `Build ${shown(target.path, cwd)} into ${shown(file, cwd)}`,
          run: async () => {
            if (!options.reportBuild(await buildDoc(target.path, file, config, registry), shown(file, cwd))) throw new PublishError("the build failed");
          },
        },
        {
          say: `Create a secret gist from ${shown(file, cwd)}: gh gist create --desc "${basename(file)} (made with adhd)" ${shown(file, cwd)}`,
          run: async () => {
            if (!gh) throw new PublishError("publishing a Doc needs the GitHub CLI, logged in (https://cli.github.com)");
            gistUrl = run([gh, "gist", "create", "--desc", `${basename(file)} (made with adhd)`, file], cwd).trim().split("\n").pop()!;
          },
        },
      ],
      get link() {
        if (!gistUrl) return "the secret gist's address, printed by gh (anyone with the link can open it)";
        return `${gistUrl}\nView the page rendered: https://gistpreview.github.io/?${gistUrl.split("/").pop()}`;
      },
      notes: gh ? [] : ["The GitHub CLI (gh) is not on PATH; install it and run `gh auth login` first."],
    };
  }

  const { collection } = target;
  const url = remoteUrl(options.remote, config.project.root);
  if (url === undefined) {
    throw new PublishError(`no git remote "${options.remote}" in ${config.project.root}; publish a site from a GitHub repository, or a single Doc as a gist`);
  }
  const repo = parseGitHubRemote(url);
  if (!repo) throw new PublishError(`git remote "${options.remote}" (${url}) is not on GitHub; GitHub Pages needs a GitHub repository`);
  const site = join(config.build.out, collection.name);
  const slug = `${repo.owner}/${repo.repo}`;
  const notes: string[] = [];
  if (!gh) notes.push(`The GitHub CLI (gh) is not on PATH, so turn on Pages yourself once: ${slug} → Settings → Pages → Deploy from a branch → ${PAGES_BRANCH}, / (root).`);
  const steps: PublishStep[] = [
    {
      say: `Build the ${collection.name} Collection into ${shown(site, cwd)}/`,
      run: async () => {
        const result = await buildCollections([collection], config.build.out, config, registry);
        if (!options.reportBuild(result, shown(join(site, "index.html"), cwd))) throw new PublishError("the build failed");
      },
    },
    {
      say: `Commit ${shown(site, cwd)}/ as the whole content of branch ${PAGES_BRANCH} of ${url}, on top of that branch's history if it exists, and push it: git push ${url} HEAD:${PAGES_BRANCH}`,
      run: async () => {
        const pushed = pushSite(site, url, PAGES_BRANCH, `adhd publish: ${collection.name}`, config.project.root);
        options.log(pushed ? `pushed ${PAGES_BRANCH} to ${url}` : `${PAGES_BRANCH} already matches the site; nothing pushed`);
      },
    },
  ];
  if (gh) {
    steps.push({
      say: `Turn on GitHub Pages for ${slug} from branch ${PAGES_BRANCH} if it is off: gh api -X POST repos/${slug}/pages -f source[branch]=${PAGES_BRANCH} -f source[path]=/`,
      run: async () => {
        const status = runSync([gh, "api", `repos/${slug}/pages`], { cwd, stdout: "pipe", stderr: "pipe" });
        if (status.exitCode === 0) return;
        const on = runSync([gh, "api", "-X", "POST", `repos/${slug}/pages`, "-f", `source[branch]=${PAGES_BRANCH}`, "-f", "source[path]=/"], { cwd, stdout: "pipe", stderr: "pipe" });
        if (on.exitCode === 0) options.log(`turned on GitHub Pages for ${slug}`);
        else options.log(`could not turn on Pages (${on.stderr.toString().trim()}); do it once in ${slug} → Settings → Pages → Deploy from a branch → ${PAGES_BRANCH}`);
      },
    });
  }
  return { steps, link: `${pagesUrl(repo)} (GitHub takes a minute or so to update it)`, notes };
}

/**
 * Commit the files in `site` as the entire tree of `branch` at `url` and push it. An existing branch keeps its
 * history (the commit goes on top, no force push). Returns false when the branch already holds exactly this site.
 * `identityFrom` is a repository whose git `user.name`/`user.email` sign the commit.
 */
export function pushSite(site: string, url: string, branch: string, message: string, identityFrom: string): boolean {
  const work = mkdtempSync(join(tmpdir(), "adhd-publish-"));
  try {
    const git = (...args: string[]) => run(["git", ...args], work);
    git("init", "-q");
    const existed = git("ls-remote", "--heads", url, branch).trim() !== "";
    if (existed) {
      git("fetch", "-q", "--depth", "1", url, branch);
      git("checkout", "-q", "-b", branch, "FETCH_HEAD");
      git("rm", "-rqf", "--ignore-unmatch", ".");
    } else {
      git("symbolic-ref", "HEAD", `refs/heads/${branch}`);
    }
    cpSync(site, work, { recursive: true, filter: (src) => basename(src) !== MARKER });
    // Serve files as they are: no Jekyll processing (it would hide folders starting with `_`).
    writeFileSync(join(work, ".nojekyll"), "");
    git("add", "-A");
    if (existed && runSync(["git", "diff", "--cached", "--quiet"], { cwd: work }).exitCode === 0) return false;
    const identity = ["user.name", "user.email"].flatMap((key) => {
      const p = runSync(["git", "config", key], { cwd: identityFrom, stdout: "pipe", stderr: "pipe" });
      const value = p.exitCode === 0 ? p.stdout.toString().trim() : "";
      return value ? ["-c", `${key}=${value}`] : [];
    });
    git(...identity, "commit", "-q", "-m", message);
    git("push", "-q", url, `HEAD:refs/heads/${branch}`);
    return true;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
