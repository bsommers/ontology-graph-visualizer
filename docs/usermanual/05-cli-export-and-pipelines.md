# Chapter 5: CLI Export (`export-ir.ts`) & Production Build

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [CLI Export Pipeline (`scripts/run-export-ir.mjs` & `scripts/export-ir.ts`)](#cli-export-pipeline-scriptsrun-export-irmjs--scriptsexport-irts)
- [Supported Flags & Exit Codes](#supported-flags--exit-codes)
- [Production Build & Dynamic Chunk Splitting](#production-build--dynamic-chunk-splitting)

![CLI Export, Vite Chunk Splitting, and Verification Gate](../assets/examples/cli-export-and-verify-flow.svg)
*Node-pure export pipeline (`scripts/export-ir.ts`), Vite/Rolldown dynamic Three.js chunk splitting, and the 22-stage `scripts/verify.sh` gate.*

## CLI Export Pipeline (`scripts/run-export-ir.mjs` & `scripts/export-ir.ts`)

Run the exporter via `node scripts/run-export-ir.mjs` or `pnpm run export-ir`:

```bash
pnpm run export-ir --help
pnpm run export-ir --sample output/hospitality-4tier.json
pnpm run export-ir --sample-stack output/hospitality-stack.json
node scripts/run-export-ir.mjs output/hospitality-stack.json --format turtle --include-ogv-metadata
node scripts/run-export-ir.mjs raw_inputs/saas-cloud-devsecops-4tier.stack.json --format summary
```

## Supported Flags & Exit Codes

| Flag / Argument | Behavior |
| --- | --- |
| `--sample [output]` | Exports the default Hospitality sample `OntologySceneDocument` (default `scene-ir` to `output/hospitality-4tier.json`) |
| `--sample-stack [output]` | Exports `buildDefaultOntologyStack()` as a `stack-1.0.0` bundle (default `stack-json` to `output/hospitality-stack.json`) |
| `<input.ttl\|json> [output]` | Parses `.ttl`/`.turtle`, Scene IR `.json`, or `stack-1.0.0` bundle `.json` (preserving `manualOffsets`) |
| `--format`, `-f` | Output format: `scene-ir`, `stack-json`, `turtle`, or `summary` |
| `--include-ogv-metadata` | Emits `ogv:tier`, `ogv:graphId`, and `ogv:nodeKind` triples in `turtle` output |
| `--output`, `-o` | Explicit output file path |
| `--help`, `-h` | Prints usage and exits `0` |

Exit codes: `0` success, `1` read/parse/write error, `2` invalid flag, unknown format, or unsupported extension.

## Production Build & Dynamic Chunk Splitting

```bash
pnpm run build          # tsc --noEmit && vite build
pnpm run build:pages    # esbuild bundle for docs/assets/js/md-viewer.js
```

`src/App.tsx` loads `OntologySceneRenderer` via dynamic `import()` while `vite.config.ts` splits `three-core`, `three-engine`, and `vendor-react` via `rolldownOptions.output.codeSplitting` so all JS chunks remain under `500 kB` (`0` Vite warnings).
