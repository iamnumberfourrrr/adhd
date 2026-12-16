import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyDocOverrides, ConfigError, loadConfig } from "../src/config.ts";
import { tempDir } from "./helpers.ts";

describe("config cascade", () => {
  let home: string;
  let repo: string;
  beforeEach(() => {
    const root = realpathSync(tempDir());
    home = join(root, "home");
    repo = join(root, "myrepo");
    mkdirSync(home);
    mkdirSync(join(repo, ".git"), { recursive: true });
    mkdirSync(join(repo, "pkg", "sub"), { recursive: true });
    process.env.ADHD_HOME = home;
  });

  test("defaults: familiar Theme, project ./docs and scratch under ADHD_HOME", () => {
    const c = loadConfig(join(repo, "pkg", "sub"));
    expect(c.theme).toBe("familiar");
    expect(c.diagrams).toBe("sketch");
    expect(c.serve.port).toBe(4321);
    expect(c.chrome).toEqual({ header: true, toc: { enabled: true, minHeadings: 3 }, toggles: true, textWidth: "measure", mode: "auto", themes: [], credit: true });
    expect(c.project).toEqual({ root: repo, name: "myrepo" });
    expect(c.collections).toEqual([
      { name: "project", path: join(repo, "docs") },
      { name: "scratch", path: join(home, "scratch", "myrepo") },
    ]);
  });

  test("project overrides global overrides defaults; Doc frontmatter overrides both", () => {
    writeFileSync(join(home, "config.yaml"), "theme: paper\nchrome: { toc: { minHeadings: 5 }, toggles: false, textWidth: wide }\nserve: { port: 5000 }\ncollections:\n  - { name: notes, path: notes }\n");
    writeFileSync(join(repo, "pkg", ".adhd.yaml"), "theme: swiss\nchrome: { header: false }\ncollections:\n  - { name: project, path: ./documentation }\n");
    const c = loadConfig(join(repo, "pkg", "sub"));
    expect(c.theme).toBe("swiss");
    expect(c.chrome).toEqual({ header: false, toc: { enabled: true, minHeadings: 5 }, toggles: false, textWidth: "wide", mode: "auto", themes: [], credit: true });
    expect(c.serve.port).toBe(5000);
    expect(c.collections).toEqual([
      { name: "project", path: join(repo, "pkg", "documentation") },
      { name: "scratch", path: join(home, "scratch", "myrepo") },
      { name: "notes", path: join(home, "notes") },
    ]);
    const doc = applyDocOverrides(c, { theme: "terminal", chrome: { toc: false, textWidth: "measure" } });
    expect(doc.theme).toBe("terminal");
    expect(doc.chrome).toEqual({ header: false, toc: { enabled: false, minHeadings: 5 }, toggles: false, textWidth: "measure", mode: "auto", themes: [], credit: true });
  });

  test(".adhd.yaml above the git root is ignored", () => {
    writeFileSync(join(repo, "..", ".adhd.yaml"), "theme: outside\n");
    expect(loadConfig(repo).theme).toBe("familiar");
  });

  test("invalid config names the file and the key", () => {
    writeFileSync(join(repo, ".adhd.yaml"), "diagrams: fancy\nthemes: x\n");
    expect(() => loadConfig(repo)).toThrow(ConfigError);
    expect(() => loadConfig(repo)).toThrow(/\.adhd\.yaml: diagrams: .*; \(root\): Unrecognized key\(s\) in object: 'themes'/);
  });
});
