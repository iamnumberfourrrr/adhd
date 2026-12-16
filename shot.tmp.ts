import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--allow-file-access-from-files"] });
const p = await b.newPage();
const failed: string[] = [];
p.on("requestfailed", (r) => failed.push(r.url()));
p.on("pageerror", (e) => failed.push(String(e)));
const base = "file:///tmp/snt/proj/dist/adhd/project/";
for (const w of [1440, 390]) {
  await p.setViewport({ width: w, height: 900 });
  await p.goto(base + "latest/adr/0001-bun.html", { waitUntil: "load" });
  await p.screenshot({ path: `/tmp/snt/m-build-${w}.png` });
}
await p.setViewport({ width: 1440, height: 900 });
await p.goto(base + "latest/adr/0001-bun.html", { waitUntil: "load" });
console.log("edit:", await p.$eval(".adhd-page-foot a", (a) => a.getAttribute("href")));
await p.select(".adhd-toggle[data-toggle=site-theme]", "paper");
await new Promise((r) => setTimeout(r, 300));
console.log("theme css:", await p.$eval("#adhd-theme", (l) => l.getAttribute("href")));
await p.click(".adhd-pager-next");
await p.waitForNavigation({ waitUntil: "load" }).catch(() => {});
console.log("next page", p.url(), "theme", await p.$eval("html", (e) => e.dataset.theme), await p.$eval("#adhd-theme", (l) => l.getAttribute("href")));
const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
console.log("bg", bg);
await Promise.all([p.waitForNavigation(), p.select(".adhd-site-version", "../../v1.0/index.html")]);
console.log("version ->", p.url(), "theme", await p.$eval("html", (e) => e.dataset.theme));
await p.click(".adhd-toggle[data-toggle=mode]");
console.log("mode", await p.$eval("html", (e) => e.dataset.mode));
console.log("failed", failed);
await b.close();
