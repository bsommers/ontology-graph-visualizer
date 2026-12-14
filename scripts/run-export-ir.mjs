import process from "node:process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const { runExportCli } = await server.ssrLoadModule("/scripts/export-ir.ts");
  const code = await runExportCli(process.argv.slice(2));
  process.exitCode = code;
} catch (err) {
  const detail = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Export failed: ${detail}\n`);
  process.exitCode = 1;
} finally {
  await server.close();
}
