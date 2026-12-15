import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Tests never touch the real ~/.adhd: anything that writes under ADHD_HOME without setting its own
// (e.g. the diagram cache while checking Component examples) lands in a throwaway dir.
const home = mkdtempSync(join(tmpdir(), "adhd-test-home-"));
process.env.ADHD_HOME = home;
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
