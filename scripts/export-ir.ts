import { serializeSceneDocument } from "../src/ingest/exportIr";
import { buildHospitalitySampleDocument } from "../src/ingest/hospitalitySample";
import { parseJsonIr, type ParseResult } from "../src/ingest/loader";
import { parseTurtleSubset } from "../src/ingest/turtleLoader";
import type { OntologySceneDocument } from "../src/model/ontologyGraph";

interface FsPromisesModule {
  mkdir(path: string, options?: { readonly recursive?: boolean }): Promise<string | undefined>;
  readFile(path: string, encoding: "utf8"): Promise<string>;
  writeFile(path: string, data: string, encoding: "utf8"): Promise<void>;
}

interface PathModule {
  dirname(p: string): string;
  extname(p: string): string;
  resolve(...paths: string[]): string;
}

interface ProcessModule {
  readonly argv: readonly string[];
  exit(code?: number): never;
  readonly stderr: { write(chunk: string): boolean };
  readonly stdout: { write(chunk: string): boolean };
}

interface UrlModule {
  pathToFileURL(path: string): { readonly href: string };
}

async function loadBuiltin<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const DEFAULT_OUTPUT_PATH = "output/hospitality-4tier.json";

/** Runs the JSON-IR export CLI for `--sample` or an input `.ttl`/`.json` ontology file. */
export async function runExportCli(args: readonly string[]): Promise<number> {
  const [fsPromises, pathMod, procMod] = await Promise.all([
    loadBuiltin<FsPromisesModule>("node:fs/promises"),
    loadBuiltin<PathModule>("node:path"),
    loadBuiltin<ProcessModule>("node:process"),
  ]);

  const writeOut = (message: string): void => {
    procMod.stdout.write(`${message}\n`);
  };
  const writeErr = (message: string): void => {
    procMod.stderr.write(`${message}\n`);
  };

  if (args.includes("--help") || args.includes("-h")) {
    writeOut("Usage: export-ir.ts [--sample [output.json] | <input.ttl|json> [output.json]]");
    return 0;
  }

  let doc: OntologySceneDocument;
  let outputPath = DEFAULT_OUTPUT_PATH;

  if (args.length === 0 || args[0] === "--sample") {
    doc = buildHospitalitySampleDocument();
    if (args[1]) {
      outputPath = args[1];
    }
  } else if (args[0].startsWith("-")) {
    writeErr(`Unknown flag "${args[0]}". Use --help for usage.`);
    return 2;
  } else {
    const inputPath = args[0];
    if (args[1]) {
      outputPath = args[1];
    }
    const raw = await fsPromises.readFile(inputPath, "utf8");
    const ext = pathMod.extname(inputPath).toLowerCase();
    let result: ParseResult<OntologySceneDocument>;

    if (ext === ".ttl" || ext === ".turtle") {
      result = parseTurtleSubset(raw);
    } else if (ext === ".json") {
      result = parseJsonIr(raw);
    } else {
      writeErr(`Unsupported input extension "${ext}". Expected .ttl or .json.`);
      return 2;
    }

    if (!result.ok) {
      writeErr(`Failed to parse "${inputPath}": ${result.error}`);
      return 1;
    }
    doc = result.value;
  }

  const serialized = serializeSceneDocument(doc);
  await fsPromises.mkdir(pathMod.dirname(outputPath), { recursive: true });
  await fsPromises.writeFile(outputPath, serialized, "utf8");
  writeOut(`Exported ${doc.nodes.length} nodes and ${doc.edges.length} edges to ${outputPath}`);
  return 0;
}

async function mainIfDirect(): Promise<void> {
  const [procMod, pathMod, urlMod] = await Promise.all([
    loadBuiltin<ProcessModule>("node:process"),
    loadBuiltin<PathModule>("node:path"),
    loadBuiltin<UrlModule>("node:url"),
  ]);

  const entry = procMod.argv[1];
  if (typeof entry !== "string") {
    return;
  }
  if (import.meta.url !== urlMod.pathToFileURL(pathMod.resolve(entry)).href) {
    return;
  }

  try {
    const code = await runExportCli(procMod.argv.slice(2));
    procMod.exit(code);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    procMod.stderr.write(`Export failed: ${detail}\n`);
    procMod.exit(1);
  }
}

void mainIfDirect();
