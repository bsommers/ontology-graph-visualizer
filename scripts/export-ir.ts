import { serializeSceneDocument } from "../src/ingest/exportIr";
import { buildHospitalitySampleDocument } from "../src/ingest/hospitalitySample";
import { parseJsonIr, type ParseResult } from "../src/ingest/loader";
import { buildDefaultOntologyStack } from "../src/ingest/ontologyCatalog";
import {
  dumpStack,
  loadStackFromString,
  type StackDumpFormat,
} from "../src/ingest/stackIo";
import { parseTurtleSubset } from "../src/ingest/turtleLoader";
import type { OntologySceneDocument } from "../src/model/ontologyGraph";
import {
  composeStack,
  extractStackFromDocument,
  type OntologyStackState,
} from "../src/model/stackComposer";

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

const VALID_FORMATS: readonly StackDumpFormat[] = [
  "scene-ir",
  "stack-json",
  "turtle",
  "summary",
];

function defaultOutputPathForFormat(format: StackDumpFormat): string {
  switch (format) {
    case "stack-json":
      return "output/hospitality-stack.json";
    case "turtle":
      return "output/hospitality-stack.ttl";
    case "summary":
      return "output/hospitality-stack-summary.txt";
    case "scene-ir":
      return "output/hospitality-4tier.json";
  }
}

function isStackDumpFormat(value: string): value is StackDumpFormat {
  return (VALID_FORMATS as readonly string[]).includes(value);
}

function isStackBundleJson(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      (parsed as Record<string, unknown>).schemaVersion === "stack-1.0.0"
    );
  } catch {
    return false;
  }
}

interface ParsedCliArgs {
  readonly help: boolean;
  readonly sample: boolean;
  readonly sampleStack: boolean;
  readonly format?: StackDumpFormat;
  readonly includeOgvMetadata: boolean;
  readonly inputPath?: string;
  readonly outputPath?: string;
}

function parseCliArgs(
  args: readonly string[],
): { readonly ok: true; readonly value: ParsedCliArgs } | { readonly ok: false; readonly error: string } {
  let help = false;
  let sample = false;
  let sampleStack = false;
  let format: StackDumpFormat | undefined;
  let includeOgvMetadata = false;
  let outputFlagPath: string | undefined;
  const positionals: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--sample") {
      sample = true;
    } else if (arg === "--sample-stack") {
      sampleStack = true;
    } else if (arg === "--include-ogv-metadata") {
      includeOgvMetadata = true;
    } else if (arg === "--format" || arg === "-f") {
      const next = args[i + 1];
      if (!next) {
        return { ok: false, error: `Missing value for ${arg}. Expected one of: ${VALID_FORMATS.join(", ")}.` };
      }
      if (!isStackDumpFormat(next)) {
        return { ok: false, error: `Unknown format "${next}". Expected one of: ${VALID_FORMATS.join(", ")}.` };
      }
      format = next;
      i += 1;
    } else if (arg === "--output" || arg === "-o") {
      const next = args[i + 1];
      if (!next) {
        return { ok: false, error: `Missing path after ${arg}.` };
      }
      outputFlagPath = next;
      i += 1;
    } else if (arg.startsWith("-")) {
      return { ok: false, error: `Unknown flag "${arg}". Use --help for usage.` };
    } else {
      positionals.push(arg);
    }
  }

  if (sample && sampleStack) {
    return { ok: false, error: "Cannot combine --sample and --sample-stack." };
  }

  let inputPath: string | undefined;
  let outputPath = outputFlagPath;

  if (sample || sampleStack) {
    if (positionals.length > 1 || (positionals.length === 1 && outputFlagPath !== undefined)) {
      return { ok: false, error: "Too many positional arguments. Use --help for usage." };
    }
    outputPath = outputPath ?? positionals[0];
  } else if (positionals.length > 0) {
    if (positionals.length > 2 || (positionals.length === 2 && outputFlagPath !== undefined)) {
      return { ok: false, error: "Too many positional arguments. Use --help for usage." };
    }
    inputPath = positionals[0];
    outputPath = outputPath ?? positionals[1];
  }

  return {
    ok: true,
    value: {
      help,
      sample,
      sampleStack,
      format,
      includeOgvMetadata,
      inputPath,
      outputPath,
    },
  };
}

/** Runs the JSON-IR & stack-bundle export CLI for `--sample`, `--sample-stack`, or an input `.ttl`/`.json` ontology file. */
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

  const parsedArgs = parseCliArgs(args);
  if (!parsedArgs.ok) {
    writeErr(parsedArgs.error);
    return 2;
  }

  const opts = parsedArgs.value;
  if (opts.help) {
    writeOut(
      "Usage: export-ir.ts [--sample | --sample-stack | <input.ttl|json>] [output] [--format scene-ir|stack-json|turtle|summary] [--include-ogv-metadata] [--output path]",
    );
    return 0;
  }

  const format: StackDumpFormat =
    opts.format ?? (opts.sampleStack ? "stack-json" : "scene-ir");
  const outputPath = opts.outputPath ?? defaultOutputPathForFormat(format);

  let doc: OntologySceneDocument;
  let stack: OntologyStackState | undefined;

  if (opts.sampleStack) {
    stack = buildDefaultOntologyStack();
    doc = composeStack(stack).document;
  } else if (opts.sample || !opts.inputPath) {
    doc = buildHospitalitySampleDocument();
  } else {
    const raw = await fsPromises.readFile(opts.inputPath, "utf8");
    const ext = pathMod.extname(opts.inputPath).toLowerCase();

    if (ext === ".ttl" || ext === ".turtle") {
      const result: ParseResult<OntologySceneDocument> = parseTurtleSubset(raw);
      if (!result.ok) {
        writeErr(`Failed to parse "${opts.inputPath}": ${result.error}`);
        return 1;
      }
      doc = result.value;
    } else if (ext === ".json") {
      if (isStackBundleJson(raw)) {
        const stackResult = loadStackFromString(raw);
        if (!stackResult.ok) {
          writeErr(`Failed to parse "${opts.inputPath}": ${stackResult.error}`);
          return 1;
        }
        stack = stackResult.value;
        doc = composeStack(stack).document;
      } else {
        const result = parseJsonIr(raw);
        if (!result.ok) {
          writeErr(`Failed to parse "${opts.inputPath}": ${result.error}`);
          return 1;
        }
        doc = result.value;
      }
    } else {
      writeErr(`Unsupported input extension "${ext}". Expected .ttl or .json.`);
      return 2;
    }
  }

  const serialized =
    format === "scene-ir" && !stack
      ? serializeSceneDocument(doc)
      : dumpStack(stack ?? extractStackFromDocument(doc), format, {
          includeOgvMetadata: opts.includeOgvMetadata,
        });

  await fsPromises.mkdir(pathMod.dirname(outputPath), { recursive: true });
  await fsPromises.writeFile(outputPath, serialized, "utf8");
  writeOut(
    `Exported ${doc.nodes.length} nodes and ${doc.edges.length} edges (${format}) to ${outputPath}`,
  );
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
