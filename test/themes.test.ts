import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.ts";
import { compileThemeCss, listThemes, loadTheme, ThemeError } from "../src/theme/compile.ts";
import { MODED_TOKENS, SHARED_TOKENS } from "../src/theme/tokens.ts";
import { tempDir } from "./helpers.ts";

describe("bundled Themes", () => {
  const themes = listThemes();
  test("base and familiar exist", () => {
    expect(themes).toContain("base");
    expect(themes).toContain("familiar");
  });
  for (const name of themes) {
    test(`${name} resolves every semantic Token in both Modes`, () => {
      const theme = loadTheme(name);
      expect(theme.chain.at(-1)).toBe("base");
      for (const t of SHARED_TOKENS) expect(theme.shared[t]).toBeString();
      for (const t of MODED_TOKENS) {
        expect(theme.modes.light[t]).toBeString();
        expect(theme.modes.dark[t]).toBeString();
      }
    });
  }

  test("compiled CSS: light default, system dark unless forced light, forced dark", () => {
    const css = compileThemeCss(loadTheme("familiar"));
    expect(css).toMatch(/^:root \{[\s\S]*--font-body: [\s\S]*--color-bg: #ffffff;[\s\S]*color-scheme: light;\n\}/m);
    expect(css).toContain('@media (prefers-color-scheme: dark) {\n  :root:not([data-mode="light"]) {');
    expect(css).toContain(':root[data-mode="dark"] {\n  --color-bg: #0d1117;');
  });
});

describe("Theme validation", () => {
  const dir = mkdtempSync(join(tmpdir(), "adhd-themes-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name: string, body: string) => writeFileSync(join(dir, `${name}.yaml`), body);
  const complete = (name: string) => {
    const shared = SHARED_TOKENS.map((t) => `  ${t}: "1"`).join("\n");
    const moded = MODED_TOKENS.map((t) => `    ${t}: ink-1`).join("\n");
    write(name, `name: ${name}\nprimitives:\n  ink-1: "#111111"\n  ink-2: "#eeeeee"\nshared:\n${shared}\nmodes:\n  light:\n${moded}\n  dark:\n${moded}\n`);
  };
  complete("root");
  const problems = (name: string): string[] => {
    try {
      loadTheme(name, [dir]);
    } catch (err) {
      if (err instanceof ThemeError) return err.problems;
      throw err;
    }
    return [];
  };

  test("child keys override the parent, primitives resolve, literals pass through", () => {
    write("child", "name: child\nextends: root\nprimitives:\n  ink-1: \"#222222\"\nmodes:\n  dark:\n    color-bg: ink-2\n    color-text: \"rgb(1, 2, 3)\"\n");
    const theme = loadTheme("child", [dir]);
    expect(theme.chain).toEqual(["child", "root"]);
    expect(theme.modes.light["color-bg"]).toBe("#222222");
    expect(theme.modes.dark["color-bg"]).toBe("#eeeeee");
    expect(theme.modes.dark["color-text"]).toBe("rgb(1, 2, 3)");
  });

  test("missing Tokens fail, naming the Theme's file and the key", () => {
    write("partial", "name: partial\nshared:\n  font-body: serif\n");
    const p = problems("partial");
    const file = join(dir, "partial.yaml");
    expect(p).toContain(`${file}: shared.font-mono: missing Token (no Theme in partial sets it)`);
    expect(p).toContain(`${file}: modes.dark.color-bg: missing Token (no Theme in partial sets it)`);
  });

  test("unknown Tokens, unknown primitives, and extends problems fail, naming the file that set the key", () => {
    write("typo", "name: typo\nextends: root\nshared:\n  font-bdy: serif\nmodes:\n  light:\n    color-bg: paper-50\n");
    write("typo-child", "name: typo-child\nextends: typo\n");
    const typo = join(dir, "typo.yaml");
    const expected = [`${typo}: shared.font-bdy: not a shared Token`, `${typo}: modes.light.color-bg: unknown primitive "paper-50"`];
    expect(problems("typo")).toEqual(expected);
    expect(problems("typo-child")).toEqual(expected);
    write("a", "name: a\nextends: b\n");
    write("b", "name: b\nextends: a\n");
    expect(problems("a")).toEqual([`${join(dir, "b.yaml")}: extends: cycle a -> b -> a`]);
    write("orphan", "name: orphan\nextends: nowhere\n");
    expect(problems("orphan")[0]).toStartWith(`${join(dir, "orphan.yaml")}: extends: no Theme "nowhere"`);
    write("misnamed", "name: other\n");
    expect(problems("misnamed")[0]).toBe(`${join(dir, "misnamed.yaml")}: name: "other" must equal the file name`);
    expect(problems("absent")[0]).toStartWith("no absent.yaml in ");
  });
});

describe("user Themes in $ADHD_HOME/themes", () => {
  const saved = process.env.ADHD_HOME;
  const home = mkdtempSync(join(tmpdir(), "adhd-user-themes-"));
  process.env.ADHD_HOME = home;
  mkdirSync(join(home, "themes"));
  afterAll(() => {
    process.env.ADHD_HOME = saved;
    rmSync(home, { recursive: true, force: true });
  });

  test("a user Theme extends a bundled one and overrides only what it sets", () => {
    writeFileSync(join(home, "themes", "mine.yaml"), 'name: mine\nextends: paper\nmodes:\n  light:\n    color-accent: "#7a1fa2"\n');
    expect(listThemes()).toContain("mine");
    const mine = loadTheme("mine");
    expect(mine.chain).toEqual(["mine", "paper", "base"]);
    expect(mine.modes.light["color-accent"]).toBe("#7a1fa2");
    expect(mine.shared["font-body"]).toBe(loadTheme("paper").shared["font-body"]);
  });

  test("a user Theme with a bundled name replaces the bundled one", () => {
    writeFileSync(join(home, "themes", "swiss.yaml"), "name: swiss\nextends: base\n");
    expect(loadTheme("swiss").chain).toEqual(["swiss", "base"]);
    expect(listThemes().filter((t) => t === "swiss")).toHaveLength(1);
  });
});

describe("shared Theme folders (config themeDirs)", () => {
  test("searched after $ADHD_HOME/themes and before the bundled Themes; the project's before the global's", () => {
    const dir = tempDir();
    const home = join(dir, "home");
    const project = join(dir, "proj");
    const saved = process.env.ADHD_HOME;
    process.env.ADHD_HOME = home;
    try {
      for (const d of [join(home, "themes"), join(home, "brand"), join(project, ".git"), join(project, "kit")]) mkdirSync(d, { recursive: true });
      writeFileSync(join(home, "config.yaml"), "themeDirs: [brand]\n");
      writeFileSync(join(project, ".adhd.yaml"), "themeDirs: [./kit]\n");
      // `acme` only in the shared folders; the project's kit wins over the global brand folder.
      writeFileSync(join(home, "brand", "acme.yaml"), "name: acme\nextends: paper\n");
      writeFileSync(join(project, "kit", "acme.yaml"), "name: acme\nextends: swiss\n");
      // A shared folder's `paper` shadows the bundled one, and `$ADHD_HOME/themes` shadows the shared folder.
      writeFileSync(join(project, "kit", "paper.yaml"), "name: paper\nextends: base\n");
      writeFileSync(join(project, "kit", "terminal.yaml"), "name: terminal\nextends: base\n");
      writeFileSync(join(home, "themes", "terminal.yaml"), "name: terminal\nextends: familiar\n");

      expect(loadConfig(project).themeDirs).toEqual([join(project, "kit"), join(home, "brand")]);
      expect(listThemes()).toContain("acme");
      expect(loadTheme("acme").chain).toEqual(["acme", "swiss", "base"]);
      expect(loadTheme("paper").shared["font-body"]).not.toContain("Source Serif");
      expect(loadTheme("terminal").chain).toEqual(["terminal", "familiar", "base"]);

      // A project without themeDirs gets the bundled Themes back.
      rmSync(join(project, ".adhd.yaml"));
      rmSync(join(home, "config.yaml"));
      loadConfig(project);
      expect(listThemes()).not.toContain("acme");
      expect(loadTheme("paper").shared["font-body"]).toContain("Source Serif");
    } finally {
      process.env.ADHD_HOME = saved;
    }
  });
});
