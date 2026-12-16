/**
 * Headless Chromium smoke for the built visualizer (real WebGL) and the Pages docs.
 *
 * Tests whatever is in dist/; run `pnpm run build` first (verify.sh --browser does).
 * Never downloads a browser, installs packages or contacts a non-loopback host.
 * Environment: PLAYWRIGHT_MODULE_PATH, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
 * PLAYWRIGHT_BROWSERS_PATH.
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

async function loadChromium() {
  const override = process.env.PLAYWRIGHT_MODULE_PATH;
  const candidates = [
    override ? pathToFileURL(path.resolve(override)).href : null,
    "playwright-core",
    "playwright",
    playwrightNextToPathExecutable(),
  ];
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

async function visualizerJourney(browser, server) {
  const { context, page } = await openPage(browser, problems);
  await page.goto(server.url, { waitUntil: "networkidle" });
  await assertLiveCanvas(page);
  ok("app renders a live webgl2 canvas without an alert banner");
  await context.close();
}

/* ---------- main ---------- */

async function main() {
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

    const chromium = await loadChromium();
    browser = await chromium.launch({
      executablePath: findChromiumExecutable(chromium),
      args: WEBGL_ARGS,
    });
    await collectorSelfCheck(browser);

    await visualizerJourney(browser, distServer);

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
