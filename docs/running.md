# Running, Building & Verification CLI Reference

## 1. Prerequisites

| Dependency | Version / Requirement | Purpose |
| --- | --- | --- |
| **Node.js** | `>= 22.0.0` (`engines.node` in `package.json`) | Runtime for Vite, Vitest, TypeScript, and `scripts/export-ir.ts` |
| **pnpm** | `12.21.0` (recommended) | Package manager & script runner |
| **Python 3 + Inkscape or ImageMagick** *(optional)* | `python3` + `inkscape` or `magick` on `PATH` | Only needed if regenerating SVG/PNG assets with `scripts/render-brand-kit.py` |

## 2. Installation & Development Commands

```bash
pnpm install
```

| Command | Underlying Action | Purpose |
| --- | --- | --- |
| `pnpm run dev` | `vite` | Start local Vite dev server (default `http://localhost:5173/`) |
| `pnpm run build` | `tsc --noEmit && vite build` | Typecheck and build chunk-split production bundle into `dist/` |
| `pnpm run build:pages` | `esbuild site-src/md-viewer.ts ...` | Bundle GitHub Pages Markdown viewer into `docs/assets/js/` |
| `pnpm run export-ir` | `node scripts/run-export-ir.mjs` | Run JSON-IR / stack-bundle / Turtle CLI exporter |
| `pnpm run preview` | `vite preview` | Preview the built `dist/` bundle locally |
| `pnpm run typecheck` | `tsc --noEmit` | Strict TypeScript verification |
| `pnpm run lint` | `eslint . --max-warnings 0` | Zero-warning ESLint gate |
| `pnpm run test` | `vitest run` | Run all Vitest suites once |
| `pnpm run test:watch` | `vitest` | Interactive watch mode |
| `pnpm run verify` | `bash scripts/verify.sh` | Run all 23 verification stages across all tiers |
| `pnpm run verify:quick` | `bash scripts/verify.sh --quick` | Fast pre-commit gate (`lint`, `smoke`, `unit`) |

Per-tier `package.json` test shortcuts:
- `pnpm run test:smoke` (`tests/smoke`)
- `pnpm run test:unit` (`tests/unit`)
- `pnpm run test:integration` (`tests/integration`)
- `pnpm run test:system` (`tests/system`)
- `pnpm run test:perf` (`tests/perf`)
- `pnpm run test:stress` (`tests/stress`)
- `pnpm run test:torture` (`tests/torture`)
- `pnpm run test:security` (`tests/security`)

## 3. Hierarchical Verification Runner (`scripts/verify.sh`)

`scripts/verify.sh` auto-discovers stages from `tests/<tier>/*.{test,spec}.{ts,tsx}` plus `lint` (`typecheck` + `lint`) and prints **one summary line** to stdout while writing detailed logs and reports to `target/verify/`.

### CLI Flags

| Invocation | Behavior |
| --- | --- |
| `bash scripts/verify.sh` | Run full suite across all tiers (`lint`, `smoke`, `unit`, `integration`, `system`, `perf`, `stress`, `torture`, `security`) |
| `bash scripts/verify.sh --quick` | Fast gate: runs `lint,smoke,unit` tiers |
| `bash scripts/verify.sh --tier t1,t2` | Run all stages in comma-separated tiers (e.g. `--tier smoke,unit` or `--tier perf,stress,torture`) |
| `bash scripts/verify.sh --only s1 [s2...]` | Cherry-pick specific stage IDs (e.g. `--only unit:graph-model security:ingest-bounds`) |
| `bash scripts/verify.sh --match PATTERN` | Filter test case names via Vitest `-t PATTERN` (combine with `--only` or `--tier`) |
| `bash scripts/verify.sh --failed` | Re-run only stages marked `FAIL` in the last `target/verify/summary.tsv` |
| `bash scripts/verify.sh --list` | Print `<stage>\t<tier>` inventory without executing tests |
| `bash scripts/verify.sh --status` | Print the last one-line result from `target/verify/summary.tsv` (`NORUN` if absent) |
| `bash scripts/verify.sh --report` | Print `target/verify/report.md` from the last run |

### Exit Codes

| Exit Code | Meaning |
| --- | --- |
| `0` | All selected stages passed (or `--list`, `--status`, `--report` succeeded, or `--failed` found nothing failed) |
| `1` | One or more stages failed |
| `2` | Invalid CLI usage, missing flag argument, unknown stage name, or no stages matched |

### `target/verify/` Output Tree

| Path | Contents |
| --- | --- |
| `target/verify/STATUS` | Single token: `PASS` or `FAIL` |
| `target/verify/summary.tsv` | Tab-separated `<stage>\t<tier>\tPASS\|FAIL\t<secs>` |
| `target/verify/report.md` | Markdown table summarizing stage timings and log/failure pointers |
| `target/verify/junit.xml` | JUnit XML summary for CI / test tooling |
| `target/verify/<stage_dir>/status` | `PASS` or `FAIL` (note: `:` in stage ID is replaced with `_`, e.g., `unit_graph-model`) |
| `target/verify/<stage_dir>/fail.txt` | Compact deduplicated failure excerpt (`<= 40` lines), created only on `FAIL` |
| `target/verify/<stage_dir>/log` | Full stdout/stderr output for the stage |

### Discovered Stages (`scripts/verify.sh --list`)

- `lint` (`lint`)
- `smoke:scaffold` (`smoke`)
- `unit:camera-contract`, `unit:editor-commands`, `unit:editor-history`, `unit:graph-model`, `unit:hospitality-sample`, `unit:plate-layout`, `unit:saas-devops-stack`, `unit:stack-composer`, `unit:turtle-roundtrip` (`unit`)
- `integration:brand-assets`, `integration:ingest-pipeline`, `integration:editor-ui`, `integration:inspector-ui`, `integration:pages-site` (`integration`)
- `system:visualizer-e2e` (`system`)
- `perf:editor-budget`, `perf:layout-budget` (`perf`)
- `stress:navigation-flip` (`stress`)
- `torture:webgl-lifecycle` (`torture`)
- `security:ingest-bounds`, `security:model-bounds` (`security`)

## 4. JSON-IR & Stack-Bundle Export CLI (`scripts/run-export-ir.mjs` / `scripts/export-ir.ts`)

`scripts/export-ir.ts` (invoked via `node scripts/run-export-ir.mjs` or `pnpm run export-ir`) converts built-in samples (`--sample`, `--sample-stack`) or external `.ttl` / `.turtle` / Scene IR `.json` / `stack-1.0.0` bundle `.json` inputs into `scene-ir`, `stack-json`, `turtle`, or `summary` outputs.

### Usage

```bash
pnpm run export-ir --help
pnpm run export-ir --sample output/hospitality-4tier.json
pnpm run export-ir --sample-stack output/hospitality-stack.json
node scripts/run-export-ir.mjs output/hospitality-stack.json --format turtle --include-ogv-metadata
node scripts/run-export-ir.mjs raw_inputs/saas-cloud-devsecops-4tier.stack.json --format summary
```

### Flags, Defaults & Exit Codes

- **No args or `--sample [output]`:** Exports `buildHospitalitySampleDocument()` (default format `scene-ir` -> `output/hospitality-4tier.json`).
- **`--sample-stack [output]`:** Exports `buildDefaultOntologyStack()` (default format `stack-json` -> `output/hospitality-stack.json`).
- **`<input.ttl|json> [output]`:** Auto-detects `.ttl`/`.turtle`, `stack-1.0.0` bundle `.json` (preserving `manualOffsets`), or Scene IR `.json`.
- **`--format <scene-ir|stack-json|turtle|summary>` / `-f`:** Selects output serialization format.
- **`--include-ogv-metadata`:** Emits `ogv:tier`, `ogv:graphId`, and `ogv:nodeKind` triples in `turtle` output.
- **`--output <path>` / `-o <path>`:** Explicit output file path.
- **`--help` / `-h`:** Prints usage and exits `0`.
- **Exit codes:** `0` on success, `1` on parse/read/write failure, `2` on unknown flag, unknown format, or unsupported input extension.

## 5. Brand & Media Kit Generator (`scripts/render-brand-kit.py`)

Generates deterministic SVG and PNG brand assets (`assets/logo*.{svg,png}`, `public/favicon.svg`, `docs/assets/icons/*`, `docs/assets/wallpapers/*`, `docs/assets/stickers/*`, `docs/assets/media-kit/*`).

```bash
python3 scripts/render-brand-kit.py
```

- Requires `python3` standard library to emit and XML-validate (`xml.etree.ElementTree`) all SVGs.
- Requires `inkscape` (preferred) or `magick` (ImageMagick fallback) on `PATH` to rasterize PNG companions; raises `RuntimeError` if neither can produce a non-empty PNG.
- Verify all generated assets against the test suite via:
  ```bash
  bash scripts/verify.sh --only integration:brand-assets
  ```
