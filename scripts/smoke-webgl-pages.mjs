/**
 * Headless Chromium smoke for the built visualizer (real WebGL) and the Pages docs.
 *
 * Tests whatever is in dist/; run `pnpm run build` first (verify.sh --browser does).
 * Never downloads a browser, installs packages or contacts a non-loopback host.
 * Environment: PLAYWRIGHT_MODULE_PATH, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
 * PLAYWRIGHT_BROWSERS_PATH. A non-empty PLAYWRIGHT_MODULE_PATH must load and export
 * chromium; if it does not, the run fails naming the variable and never falls back.
 */
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer, request } from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(repoRoot, "dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const WEBGL_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--no-sandbox",
];

let checkCount = 0;
const problems = [];

function ok(name) {
  checkCount += 1;
  process.stdout.write(`ok - ${name}\n`);
}

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

/* ---------- static server ---------- */

async function resolveRequestFile(rootDir, basePath, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return { status: 400 };
  }
  if (pathname.includes("\0")) {
    return { status: 400 };
  }
  if (!pathname.startsWith(basePath)) {
    return { status: 404 };
  }
  const contained = (file) => file === rootDir || file.startsWith(rootDir + path.sep);
  try {
    let file = await realpath(path.resolve(rootDir, `.${path.sep}${pathname.slice(basePath.length)}`));
    if (!contained(file)) {
      return { status: 403 };
    }
    if ((await stat(file)).isDirectory()) {
      file = await realpath(path.join(file, "index.html"));
      if (!contained(file)) {
        return { status: 403 };
      }
    }
    return { status: 200, file };
  } catch {
    return { status: 404 };
  }
}

/** Loopback-only GET/HEAD file server rooted at rootDir and mounted at basePath. */
async function startStaticServer({ rootDir, basePath }) {
  const root = realpathSync(rootDir);
  const server = createServer((req, res) => {
    void (async () => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405).end();
        return;
      }
      const { status, file } = await resolveRequestFile(root, basePath, req.url ?? "/");
      if (status !== 200) {
        res.writeHead(status).end();
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(file)] ?? "application/octet-stream",
        "Content-Length": body.length,
      });
      res.end(req.method === "HEAD" ? undefined : body);
    })().catch(() => res.destroy());
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}${basePath}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

/** Sends the path verbatim (no client-side normalisation). */
function rawStatus(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: rawPath }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", reject);
    req.end();
  });
}

/* ---------- Playwright and Chromium discovery ---------- */

function playwrightNextToPathExecutable() {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const candidate = path.join(dir || ".", "playwright");
    if (existsSync(candidate)) {
      const entry = path.join(path.dirname(realpathSync(candidate)), "index.mjs");
      if (existsSync(entry)) {
        return pathToFileURL(entry).href;
      }
    }
  }
  return null;
}

/** A set PLAYWRIGHT_MODULE_PATH must load and export chromium; it never falls back. */
async function loadOverrideChromium(override) {
  const file = path.resolve(override);
  let loaded;
  try {
    loaded = await import(pathToFileURL(file).href);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(`PLAYWRIGHT_MODULE_PATH=${file} could not be imported: ${cause}`, { cause: error });
  }
  const chromium = loaded.chromium ?? loaded.default?.chromium;
  if (!chromium) {
    throw new Error(`PLAYWRIGHT_MODULE_PATH=${file} loaded but exports no chromium`);
  }
  return chromium;
}

async function loadChromium() {
  const override = process.env.PLAYWRIGHT_MODULE_PATH;
  if (override) {
    return loadOverrideChromium(override);
  }
  const candidates = ["playwright-core", "playwright", playwrightNextToPathExecutable()];
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    try {
      const loaded = await import(candidate);
      const chromium = loaded.chromium ?? loaded.default?.chromium;
      if (chromium) {
        return chromium;
      }
    } catch {
      // Try the next location.
    }
  }
  throw new Error(
    "Playwright not found. Install playwright-core system-wide or set PLAYWRIGHT_MODULE_PATH to its index.mjs.",
  );
}

function findChromiumExecutable(chromium) {
  const override = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (override) {
    check(
      existsSync(override) && statSync(override).isFile(),
      `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH does not name a file: ${override}`,
    );
    return override;
  }
  const bundled = chromium.executablePath();
  if (bundled && existsSync(bundled)) {
    return bundled;
  }
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(homedir(), ".cache", "ms-playwright");
  const layouts = [
    [/^chromium_headless_shell-(\d+)$/, ["chrome-headless-shell-linux64/chrome-headless-shell"]],
    [/^chromium-(\d+)$/, ["chrome-linux64/chrome", "chrome-linux/chrome"]],
  ];
  const entries = existsSync(cache) ? readdirSync(cache) : [];
  for (const [pattern, binaries] of layouts) {
    const revisions = entries
      .filter((name) => pattern.test(name))
      .sort((a, b) => Number(pattern.exec(b)[1]) - Number(pattern.exec(a)[1]));
    for (const revision of revisions) {
      for (const binary of binaries) {
        const file = path.join(cache, revision, binary);
        if (existsSync(file)) {
          return file;
        }
      }
    }
  }
  throw new Error(
    "Chromium not found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH or PLAYWRIGHT_BROWSERS_PATH to an existing install (this script never downloads).",
  );
}

/* ---------- page instrumentation ---------- */

/** New page whose console errors, page errors and bad or non-loopback requests are recorded. */
async function openPage(browser, sink, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") {
      sink.push(`non-loopback request: ${url.href}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("console", (message) => {
    const type = message.type();
    if (type === "error" || (type === "warning" && message.text().startsWith("mermaid:"))) {
      sink.push(`console ${type}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => sink.push(`page error: ${error.message}`));
  page.on("requestfailed", (req) =>
    sink.push(`request failed: ${req.url()} (${req.failure()?.errorText ?? "unknown"})`),
  );
  page.on("response", (res) => {
    if (res.status() >= 400) {
      sink.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  });
  return { context, page };
}

async function waitFor(predicate, message, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    check(Date.now() < deadline, message);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function collectorSelfCheck(browser) {
  const captured = [];
  const { context, page } = await openPage(browser, captured);
  await page.evaluate(() => {
    console.error("smoke-self-check-console");
    setTimeout(() => {
      throw new Error("smoke-self-check-uncaught");
    }, 0);
  });
  await waitFor(
    () =>
      captured.some((entry) => entry.includes("smoke-self-check-console")) &&
      captured.some((entry) => entry.includes("smoke-self-check-uncaught")),
    "collector self-check did not capture both a console error and an uncaught exception",
  );
  await context.close();
  ok("collector captures console errors and uncaught exceptions");
}

/* ---------- visualizer ---------- */

const byId = (page, id) => page.getByTestId(id);

async function assertNoAlert(page) {
  check(
    (await byId(page, "visualizer-alert-banner").count()) === 0,
    "visualizer-alert-banner is present",
  );
}

async function assertLiveCanvas(page) {
  const canvas = page.locator('[data-testid="ontology-viewport"] canvas');
  await canvas.waitFor({ state: "visible" });
  const box = await canvas.boundingBox();
  check(box && box.width > 0 && box.height > 0, "viewport canvas has zero size");
  const contextLost = await canvas.evaluate((element) => {
    const gl = element.getContext("webgl2");
    return gl ? gl.isContextLost() : true;
  });
  check(!contextLost, "viewport canvas has no live webgl2 context");
  await assertNoAlert(page);
}

const viewportCanvas = (page) => page.locator('[data-testid="ontology-viewport"] canvas');
const settle = (page) => page.waitForTimeout(700); // longer than the 450 ms flip transition

/** Canvas screenshot taken once two consecutive captures agree. */
async function stableShot(page) {
  await settle(page);
  let previous = await viewportCanvas(page).screenshot();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await page.waitForTimeout(200);
    const next = await viewportCanvas(page).screenshot();
    if (next.equals(previous)) {
      return next;
    }
    previous = next;
  }
  throw new Error("canvas never stopped changing");
}

const moduleIds = (page, tier) =>
  byId(page, `tier${tier}-module-row`).evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-module-id")),
  );

const tierLabels = (page) => byId(page, "viewport-tier-labels").locator(":scope > div").allInnerTexts();

const searchInput = (page) => byId(page, "viewport-search-input");
const results = (page) => byId(page, "viewport-search-results");
const inputIsFocused = (page) =>
  searchInput(page).evaluate((element) => element === element.ownerDocument.activeElement);
const blurActive = (page) => page.evaluate(() => document.activeElement?.blur());

/** Index of the current result row, or -1. */
const currentRow = (page) =>
  byId(page, "viewport-search-result").evaluateAll((rows) =>
    rows.findIndex((row) => row.getAttribute("aria-current") === "true"),
  );

async function boxOf(locator, name) {
  const box = await locator.boundingBox();
  check(box && box.width > 0 && box.height > 0, `${name} has no visible box`);
  return box;
}

const intersects = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function checkTierLabelsAndPreset(page) {
  const labels = await tierLabels(page);
  for (const tier of [1, 2, 3, 4]) {
    check(
      labels.some((label) => label.startsWith(`Tier ${tier} `)),
      `tier ${tier} label missing: ${labels.join(" | ")}`,
    );
  }
  ok("four default tier labels are present");

  await page.getByRole("tab", { name: "Stack & KGs" }).click();
  await byId(page, "load-preset-saas-cloud-devsecops-4tier").click();
  await page.locator('[data-testid="ontology-viewport"][data-node-count="127"]').waitFor();
  await page.getByRole("button", { name: "Iso", exact: true }).click();
  ok("SaaS preset loads 127 nodes and is framed with the Iso preset");
}

async function checkScreenshotControl(page) {
  await stableShot(page);
  const first = await viewportCanvas(page).screenshot();
  const second = await viewportCanvas(page).screenshot();
  check(first.equals(second), "two canvas screenshots with no action differ");
  ok("control: unchanged canvas screenshots are identical");
}

/** Returns screenshot A, the unfiltered and unselected stack. */
async function checkReorderAndUndo(page) {
  const before = await moduleIds(page, 4);
  check(before.length >= 2, "SaaS preset needs two Tier 4 modules");
  const shotA = await stableShot(page);
  await byId(page, "tier4-module-row").first().locator('[data-testid^="module-move-down-"]').click();
  const swapped = [before[1], before[0], ...before.slice(2)];
  check(sameJson(await moduleIds(page, 4), swapped), "move-down did not swap the first two rows");
  check(!(await stableShot(page)).equals(shotA), "module reorder did not change the canvas");
  await byId(page, "toolbar-undo").click();
  check(sameJson(await moduleIds(page, 4), before), "Undo did not restore the module order");
  check((await stableShot(page)).equals(shotA), "Undo did not restore the canvas");
  ok("module reorder changes rows and canvas, and Undo restores both exactly");
  return shotA;
}

async function checkTierFilter(page, shotA) {
  const boxBefore = await boxOf(viewportCanvas(page), "canvas");
  await byId(page, "viewport-search-tier").selectOption("1");
  await searchInput(page).focus();
  await page.keyboard.press("Escape");
  await results(page).waitFor({ state: "hidden" });
  const filtered = await stableShot(page);
  const boxAfter = await boxOf(viewportCanvas(page), "canvas");
  check(sameJson(boxBefore, boxAfter), `tier filter moved the canvas: ${JSON.stringify([boxBefore, boxAfter])}`);
  check(!filtered.equals(shotA), "tier filter did not change the canvas");
  await byId(page, "viewport-search-clear").click();
  check((await stableShot(page)).equals(shotA), "clearing the filter did not restore the canvas");
  ok("tier filter dims the scene without resizing it, and clear restores it exactly");
}

async function checkSearchJump(page) {
  await searchInput(page).fill("vpc-prod-core");
  await searchInput(page).press("Enter");
  const inspector = byId(page, "node-inspector-body");
  await inspector.filter({ hasText: "vpc-prod-core" }).waitFor();
  const first = byId(page, "viewport-search-result").first();
  check(
    (await first.getAttribute("data-node-id")) === "inst:vpc_prod_core",
    "first result is not inst:vpc_prod_core",
  );
  ok("Enter jumps to vpc-prod-core in the inspector");

  // Selection and highlight are identical in both shots, so only the camera can differ.
  await page.getByRole("button", { name: "Iso", exact: true }).click();
  await results(page).waitFor({ state: "hidden" });
  const preset = await stableShot(page);
  await searchInput(page).focus();
  await searchInput(page).press("Enter");
  await page.keyboard.press("Escape");
  await results(page).waitFor({ state: "hidden" });
  const jumped = await stableShot(page);
  check(!jumped.equals(preset), "re-jumping from a fixed camera preset did not move the camera");
  ok("re-jumping to the selected node from the Iso preset moves the camera");
}

/** Node labels of the first two result rows plus their node ids. */
const firstNodeRows = (page) =>
  byId(page, "viewport-search-result").evaluateAll((rows) =>
    rows.slice(0, 2).map((row) => ({
      id: row.getAttribute("data-node-id"),
      label: row.querySelectorAll("span")[1]?.textContent ?? "",
    })),
  );

const inspectorTitle = async (page) =>
  ((await byId(page, "node-inspector-body").innerText()).split("\n")[0] ?? "").trim();

async function checkMatchCycling(page) {
  await byId(page, "viewport-search-clear").click();
  await searchInput(page).fill("vpc");
  await searchInput(page).press("Enter");
  const [first, second] = await firstNodeRows(page);
  check(first && second && first.id !== second.id, "query vpc needs two distinct node matches");
  check((await currentRow(page)) === 0, "Enter did not make the first row current");
  await byId(page, "node-inspector-body").filter({ hasText: first.label }).waitFor();
  check((await inspectorTitle(page)) === first.label, "inspector title is not the first match");
  await byId(page, "viewport-search-next").click();
  check((await currentRow(page)) === 1, "next did not move to the second row");
  await byId(page, "node-inspector-body").filter({ hasText: second.label }).waitFor();
  check((await inspectorTitle(page)) === second.label, "inspector title did not follow next");
  await byId(page, "viewport-search-prev").click();
  check((await currentRow(page)) === 0, "previous did not return to the first row");
  await byId(page, "node-inspector-body").filter({ hasText: first.label }).waitFor();
  check((await inspectorTitle(page)) === first.label, "inspector title did not follow previous");
  ok("next and previous move the current row and the inspector title through both vpc matches");
}

async function checkHiddenTierReveal(page) {
  await byId(page, "viewport-search-clear").click();
  await byId(page, "toggle-tier-4").click();
  check((await byId(page, "toggle-tier-4").getAttribute("aria-pressed")) === "false", "tier 4 did not hide");
  await searchInput(page).fill("vpc-prod-core");
  await searchInput(page).press("Enter");
  check(
    (await byId(page, "toggle-tier-4").getAttribute("aria-pressed")) === "true",
    "jump did not reveal the hidden tier",
  );
  ok("jumping to a node on a hidden tier reveals the tier");
}

async function checkResultList(page) {
  await searchInput(page).fill("a");
  const rows = byId(page, "viewport-search-result");
  check((await rows.count()) === 50, `expected 50 result rows, got ${await rows.count()}`);
  const counter = await byId(page, "viewport-search-count").innerText();
  check(counter.startsWith("Showing 50 of"), `unexpected counter: ${counter}`);
  ok("a broad query is capped at 50 rows with the true total in the counter");

  await byId(page, "viewport-search-next").click();
  await byId(page, "viewport-search-next").click();
  check((await currentRow(page)) === 1, "next did not advance to the second match");
  await byId(page, "viewport-search-prev").click();
  await byId(page, "viewport-search-prev").click();
  const last = await currentRow(page);
  check(last === 49, `previous did not wrap to the last match (row ${last})`);
  const list = await boxOf(results(page), "result list");
  const row = await boxOf(rows.nth(last), "current result row");
  check(
    row.y >= list.y - 1 && row.y + row.height <= list.y + list.height + 1,
    "current row is not scrolled into view",
  );
  ok("next and previous cycle matches, wrap, and scroll the current row into view");

  await page.getByRole("banner").click({ position: { x: 5, y: 5 } });
  await results(page).waitFor({ state: "hidden" });
  ok("moving focus away closes the result list");

  await searchInput(page).fill("zzz-no-such-entity");
  await byId(page, "viewport-search-empty").waitFor({ state: "visible" });
  check((await viewportCanvas(page).count()) === 1, "canvas disappeared on an empty result");
  ok("a query with no match shows the empty state and keeps the canvas");
}

async function checkKeyboard(page) {
  await page.keyboard.press("Escape");
  await results(page).waitFor({ state: "hidden" });
  for (const shortcut of ["/", "Control+k"]) {
    await blurActive(page);
    check(!(await inputIsFocused(page)), "search input did not blur");
    await page.keyboard.press(shortcut);
    check(await inputIsFocused(page), `${shortcut} did not focus the search input`);
  }
  await byId(page, "viewport-search-clear").click();
  await blurActive(page);
  const before = await tierLabels(page);
  const shotBefore = await stableShot(page);
  await page.keyboard.press("f");
  check(sameJson(await tierLabels(page), [...before].reverse()), "f did not reverse the tier labels");
  check(!(await stableShot(page)).equals(shotBefore), "crown/roots flip did not change the canvas");
  ok("Escape, / and Ctrl+K work, and f flips crown/roots");
}

/** Row id of the aria-current result, or null. */
const currentRowId = (page) =>
  byId(page, "viewport-search-result").evaluateAll(
    (rows) => rows.find((row) => row.getAttribute("aria-current") === "true")?.getAttribute("data-node-id") ?? null,
  );
const firstRowId = (page) => byId(page, "viewport-search-result").first().getAttribute("data-node-id");

/** WR-02: the highlighted result follows its entity across a module reorder and Undo. */
async function checkActiveMatchSurvivesReorder(page) {
  await searchInput(page).fill("prod");
  await searchInput(page).press("Enter");
  const recorded = await firstRowId(page);
  check(recorded && (await currentRowId(page)) === recorded, "Enter did not make the first row current");
  const before = await moduleIds(page, 4);
  await byId(page, "tier4-module-row").first().locator('[data-testid^="module-move-down-"]').click();
  check(
    sameJson(await moduleIds(page, 4), [before[1], before[0], ...before.slice(2)]),
    "move-down did not swap the first two Tier 4 rows",
  );
  await searchInput(page).focus();
  await results(page).waitFor({ state: "visible" });
  check((await firstRowId(page)) !== recorded, "reorder did not change the result order, check is vacuous");
  check((await currentRowId(page)) === recorded, "the current row no longer follows its entity after reorder");
  await byId(page, "toolbar-undo").click();
  check(sameJson(await moduleIds(page, 4), before), "Undo did not restore the Tier 4 order");
  await searchInput(page).focus();
  await results(page).waitFor({ state: "visible" });
  check((await currentRowId(page)) === recorded, "the current row no longer follows its entity after Undo");
  await byId(page, "viewport-search-clear").click();
  ok("the current result keeps its entity across a module reorder and Undo");
}

/** WR-01: after a jump the result list does not hide the canvas centre. */
async function checkJumpTargetNotCovered(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await searchInput(page).fill("a");
  await searchInput(page).press("Enter");
  await results(page).waitFor({ state: "visible" });
  const canvas = await boxOf(viewportCanvas(page), "canvas");
  const list = await boxOf(results(page), "result list");
  const centre = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
  check(
    !(centre.x >= list.x && centre.x <= list.x + list.width && centre.y >= list.y && centre.y <= list.y + list.height),
    `the result list covers the canvas centre: ${JSON.stringify({ centre, list })}`,
  );
  const tag = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null,
    centre,
  );
  check(tag === "CANVAS", `the element at the canvas centre is ${tag}, not the canvas`);
  await byId(page, "viewport-search-clear").click();
  ok("after a jump at 1280x720 the result list leaves the canvas centre uncovered");
}

async function checkSearchBarGeometry(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await searchInput(page).fill("q".repeat(200));
  const bar = searchInput(page).locator("..");
  const barBox = await boxOf(bar, "search bar");
  check(
    await bar.evaluate((element) => element.scrollWidth <= element.clientWidth),
    "search bar overflows horizontally",
  );
  const labelBox = await boxOf(byId(page, "viewport-tier-labels"), "tier labels");
  check(!intersects(barBox, labelBox), "search bar overlaps the tier labels");
  await byId(page, "toggle-move-xz-mode").click();
  const bannerBox = await boxOf(byId(page, "move-xz-banner"), "move-xz banner");
  check(!intersects(await boxOf(bar, "search bar"), bannerBox), "search bar overlaps the move-xz banner");
  await byId(page, "toggle-move-xz-mode").click();
  await byId(page, "move-xz-banner").waitFor({ state: "detached" });
  ok("a 200-character query keeps the search bar clear of the overlays at 1280x720");
  await byId(page, "viewport-search-clear").click();
}

/** Clicks both move buttons of one row (up then down) and requires them inside the sidebar. */
async function exerciseRowButtons(page, tier, moduleId) {
  const sidebar = page.getByRole("complementary", { name: "Tier Analytics and Stack" });
  const before = await moduleIds(page, tier);
  for (const direction of ["up", "down"]) {
    const button = byId(page, `module-move-${direction}-${moduleId}`);
    await button.scrollIntoViewIfNeeded();
    const box = await boxOf(button, `tier ${tier} move-${direction}`);
    const bounds = await boxOf(sidebar, "left sidebar");
    check(
      box.x >= bounds.x &&
        box.x + box.width <= bounds.x + bounds.width &&
        box.y >= bounds.y &&
        box.y + box.height <= bounds.y + bounds.height,
      `tier ${tier} move-${direction} button is outside the left sidebar`,
    );
    await button.click();
  }
  check(sameJson(await moduleIds(page, tier), before), `tier ${tier} up then down did not round-trip`);
}

async function checkLongModuleList(page) {
  const count = await byId(page, "tier4-module-row").count();
  await page.getByLabel("New knowledge graph label").fill("W".repeat(300));
  await page.getByRole("button", { name: "+ Create Knowledge Graph" }).click();
  await waitFor(
    async () => (await byId(page, "tier4-module-row").count()) === count + 1,
    "creating a knowledge graph added no Tier 4 row",
  );
  const row = byId(page, "tier4-module-row").last();
  check(
    await row
      .locator("span[title]")
      .evaluate((element) => element.scrollWidth > element.clientWidth),
    "the 300-character module name is not truncated",
  );
  await exerciseRowButtons(page, 4, await row.getAttribute("data-module-id"));
  const tier3 = await moduleIds(page, 3);
  check(tier3.length >= 2, "expected at least two Tier 3 modules");
  await exerciseRowButtons(page, 3, tier3[tier3.length - 1]);
  ok("long names truncate and the move buttons of long lists stay inside the sidebar and clickable");
}

/** Minimal stack-1.0.0 bundle; `mutate` edits the parsed object before it is serialised. */
function minimalStackBundle(mutate) {
  const bundle = {
    schemaVersion: "stack-1.0.0",
    stack: {
      id: "smoke-null-fields",
      title: "Smoke null fields",
      tier1Foundation: {
        id: "t1",
        name: "T1",
        tier: 1,
        graphs: [{ id: "g1", label: "G1", tier: 1 }],
        nodes: [
          { id: "n1", label: "One", tier: 1, graphId: "g1" },
          { id: "n2", label: "Two", tier: 1, graphId: "g1" },
        ],
        edges: [{ id: "e1", source: "n1", target: "n2", predicate: "ex:rel" }],
      },
      tier2Middle: [],
      tier3Domains: [],
      tier4Graphs: [],
      crossLayerLinks: [],
    },
  };
  mutate(bundle.stack);
  return Buffer.from(JSON.stringify(bundle), "utf8");
}

const nodeCount = async (page) =>
  Number(await byId(page, "ontology-viewport").getAttribute("data-node-count"));

async function uploadStack(page, name, buffer) {
  await page
    .getByLabel("Load Stack", { exact: true })
    .setInputFiles({ name, mimeType: "application/json", buffer });
}

/** Last check of the journey: it replaces the loaded stack (CR-01). */
async function checkNullFieldBundle(page) {
  const before = await nodeCount(page);
  await uploadStack(
    page,
    "numeric-uri.json",
    minimalStackBundle((stack) => {
      stack.tier1Foundation.nodes[0].uri = 42;
    }),
  );
  const banner = byId(page, "visualizer-alert-banner");
  await banner.waitFor({ state: "visible" });
  const text = await banner.innerText();
  check(
    text.includes("Invalid node") && text.includes("t1"),
    `refusal banner does not name the node and module: ${text}`,
  );
  check((await nodeCount(page)) === before, "a refused bundle changed the loaded stack");
  ok("a bundle with a numeric uri is refused with the alert banner and loads nothing");

  await uploadStack(
    page,
    "null-fields.json",
    minimalStackBundle((stack) => {
      stack.tier1Foundation.nodes[0].uri = null;
      stack.tier1Foundation.edges[0].label = null;
    }),
  );
  await waitFor(async () => (await nodeCount(page)) === 2, "null-field bundle did not load");
  await waitFor(async () => (await banner.count()) === 0, "alert banner stayed after a good load");
  await searchInput(page).fill("zzz-no-such-entity");
  await byId(page, "viewport-search-empty").waitFor({ state: "visible" });
  check((await viewportCanvas(page).count()) === 1, "canvas disappeared on a null-field search");
  await searchInput(page).fill("n1");
  check(
    (await byId(page, "viewport-search-result").first().getAttribute("data-node-id")) === "n1",
    "first result for n1 is not node n1",
  );
  await byId(page, "viewport-search-clear").click();
  ok("a bundle with null optional fields loads and survives a non-matching search");
}

async function visualizerJourney(browser, server) {
  const { context, page } = await openPage(browser, problems);
  await page.goto(server.url, { waitUntil: "networkidle" });
  await assertLiveCanvas(page);
  ok("app renders a live webgl2 canvas without an alert banner");

  await checkTierLabelsAndPreset(page);
  await checkScreenshotControl(page);
  const shotA = await checkReorderAndUndo(page);
  await checkTierFilter(page, shotA);
  await checkSearchJump(page);
  await checkMatchCycling(page);
  await checkHiddenTierReveal(page);
  await checkResultList(page);
  await checkKeyboard(page);
  await checkActiveMatchSurvivesReorder(page);
  await checkSearchBarGeometry(page);
  await checkJumpTargetNotCovered(page);
  await checkLongModuleList(page);
  await checkNullFieldBundle(page);

  await assertLiveCanvas(page);
  ok("alert banner is still absent after the journey");
  await context.close();
}

/* ---------- docs ---------- */

async function openDoc(page, server, doc) {
  await page.goto(`${server.url}index.html?doc=${doc}`, { waitUntil: "networkidle" });
  await page.locator("#md-viewer:not([hidden]):not([aria-busy])").waitFor();
}

async function docsJourney(browser, server) {
  const { context, page } = await openPage(browser, problems);
  const subresources = [];
  page.on("request", (req) => {
    if (req.resourceType() !== "document") {
      subresources.push(new URL(req.url()).pathname);
    }
  });

  await page.goto(`${server.url}index.html`, { waitUntil: "networkidle" });
  check((await page.locator("#explorer-grid > *").count()) > 0, "#explorer-grid is empty");
  const broken = await page.evaluate(async () => {
    const failed = [];
    for (const image of document.images) {
      image.loading = "eager";
      await image.decode().catch(() => failed.push(image.getAttribute("src")));
    }
    return failed;
  });
  check(broken.length === 0, `images failed to decode: ${broken.join(", ")}`);
  await page.waitForLoadState("networkidle");
  ok("docs index fills the explorer grid and every image decodes");

  await openDoc(page, server, "usermanual/01-getting-started.md");
  await page.locator("#md-body h1").first().waitFor();
  check((await page.locator("#md-toc a").count()) > 0, "#md-toc has no links");
  ok("md-viewer renders a manual chapter with a table of contents");

  await openDoc(page, server, "architecture.md");
  const diagrams = page.locator("pre.mermaid");
  const total = await diagrams.count();
  check(total > 0, "architecture.md has no Mermaid diagram");
  for (let index = 0; index < total; index += 1) {
    const diagram = diagrams.nth(index);
    check((await diagram.locator("svg").count()) > 0, `Mermaid diagram ${index} has no svg`);
    check(
      (await diagram.locator('svg[aria-roledescription="error"]').count()) === 0,
      `Mermaid diagram ${index} is an error diagram`,
    );
  }
  ok(`all ${total} Mermaid diagrams render as svg without errors`);

  subresources.length = 0;
  await page.goto(`${server.url}index.html?doc=../../etc/passwd.md`, { waitUntil: "networkidle" });
  await page.locator("#md-viewer").waitFor({ state: "attached" });
  check(
    await page.locator("#md-viewer").evaluate((element) => element.hidden),
    "traversal ?doc= opened the viewer",
  );
  check(
    !subresources.some((pathname) => pathname.includes("passwd")),
    "traversal ?doc= requested a passwd path",
  );
  ok("a traversal ?doc= value is rejected without a request");
  await context.close();
}

/* ---------- main ---------- */

async function main() {
  // First, so a bad override is reported without a build, a server or a browser.
  const chromium = await loadChromium();
  check(existsSync(path.join(distDir, "index.html")), "dist/index.html is missing. Run 'pnpm run build' first");

  const servers = [];
  let browser = null;
  try {
    const distServer = await startStaticServer({ rootDir: distDir, basePath: "/" });
    servers.push(distServer);
    for (const rawPath of [
      "/%2e%2e/package.json",
      "/..%2f..%2fpackage.json",
      "/%2e%2e%2fpackage.json",
    ]) {
      const status = await rawStatus(distServer.port, rawPath);
      check(status === 403 || status === 404, `traversal ${rawPath} returned ${status}`);
    }
    ok("static server refuses encoded path traversal");

    browser = await chromium.launch({
      executablePath: findChromiumExecutable(chromium),
      args: WEBGL_ARGS,
    });
    await collectorSelfCheck(browser);

    await visualizerJourney(browser, distServer);
    const docsServer = await startStaticServer({
      rootDir: path.join(repoRoot, "docs"),
      basePath: "/ontology-graph-visualizer/",
    });
    servers.push(docsServer);
    await docsJourney(browser, docsServer);

    check(problems.length === 0, `${problems.length} browser error(s) recorded`);
    ok("no console errors, page errors, failed or 4xx requests");
  } finally {
    await browser?.close();
    await Promise.all(servers.map((server) => server.close()));
  }
}

try {
  await main();
  process.stdout.write(`SMOKE PASS ${checkCount} checks\n`);
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  process.stdout.write(`SMOKE FAIL: ${reason}\n`);
  for (const problem of problems) {
    process.stdout.write(`  ${problem}\n`);
  }
  process.exitCode = 1;
}
