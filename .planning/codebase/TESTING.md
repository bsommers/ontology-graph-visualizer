# Testing Patterns

**Analysis Date:** 2026-12-13

## Test Framework

**Runner:**
- Vitest `5.1.1` configured in `vitest.config.ts`
- Test environment: `node` (`environment: "node"`), matching `tests/**/*.test.{ts,tsx}`
- Hierarchical runner: `scripts/verify.sh` auto-discovers `lint` plus all 8 tiers under `tests/<tier>/` and writes machine/human artifacts to `target/verify/` (`STATUS`, `summary.tsv`, `report.md`, `junit.xml`, `<stage>/log`, `<stage>/fail.txt`)

**Assertion Library:**
- Vitest built-in `expect`
- Common matchers: `toBe`, `toEqual`, `toContain`, `toHaveLength`, `toBeCloseTo`, `toBeGreaterThanOrEqual`, `toBeLessThan`, `objectContaining`

**Run Commands:**
```bash
bash scripts/verify.sh --quick                       # lint (typecheck + eslint) + smoke + unit
bash scripts/verify.sh --tier smoke,unit             # Run specific comma-separated tiers
bash scripts/verify.sh --only unit:graph-model --match "cross-tier"  # Cherry-pick stage & test name
bash scripts/verify.sh                               # Full suite across lint + all 8 test tiers
pnpm run test                                        # Direct vitest run across tests/**/*.test.{ts,tsx}
pnpm run test:watch                                  # Vitest watch mode
```

## Test File Organization

**Location:**
- Separate `tests/` tree organized into 8 verification tiers plus `tests/fixtures/` (documented in `tests/README.md`)
- No collocated `*.test.ts` files inside `src/`

**Naming:**
- `kebab-case.test.ts` for headless Node tests; `kebab-case.test.tsx` for JSX/React SSR widget tests (`tests/integration/editor-ui.test.tsx`, `tests/integration/inspector-ui.test.tsx`)

**Structure:**
```
tests/
  smoke/        # Fast boot, dependency resolution, config sanity (< 2s)
  unit/         # Isolated pure logic (model, layout, camera, turtle roundtrip)
  integration/  # Adapter contracts, ingest/export roundtrips, React SSR UI panels
  system/       # End-to-end user journeys with mocked WebGL backend
  perf/         # Latency and structural-sharing memory budgets
  stress/       # High-volume rapid flip/camera state transitions
  torture/      # Fault injection, WebGL context loss/restore, disposal checks
  security/     # Payload byte limits, node/edge bounds, XSS/URI sanitization
  fixtures/     # Shared fixture directory
```

## Test Structure

**Suite Organization:**
```typescript
import { describe, expect, it } from "vitest";
import { validateSceneDocument } from "../../src/index";

describe("feature or test case group (TC-XX)", () => {
  it("describes expected invariant or behavior", () => {
    // arrange, act, assert sequentially
    expect(result).toEqual(expected);
  });
});
```

**Patterns:**
- Import Vitest helpers explicitly (`describe`, `expect`, `it`, `vi`, `afterEach`); globals are disabled
- Clean up temporary directories via `afterEach` (`tests/integration/ingest-pipeline.test.ts`)
- React UI tests run in Node without jsdom using `renderToStaticMarkup` from `react-dom/server` wrapped in `lumagrid` `<ThemeProvider theme={darkTheme}>` (`tests/integration/editor-ui.test.tsx`, `tests/integration/inspector-ui.test.tsx`)
- Headless Node tests avoid importing `lumagrid` directly when only transforms are needed, using `lumagrid/transforms` instead (`tests/smoke/scaffold.test.ts`)

## Mocking

**Framework:**
- Vitest `vi.fn()` for spy assertions and lightweight harness stubs (no `vi.mock()` module hoisting observed)

**Patterns:**
- Inject custom `WebGLBackendLike` and `BackendFactory` harnesses into `OntologySceneRenderer` plus mock canvas/container objects (`tests/system/visualizer-e2e.test.ts`, `tests/torture/webgl-lifecycle.test.ts`)
- Dynamic `node:*` module loading via `import(/* @vite-ignore */ specifier)` when testing CLI/file I/O under browser-shared `tsconfig.json` (`tests/integration/ingest-pipeline.test.ts`)

**What to Mock:**
- WebGL renderer backend, HTML canvas event listeners, and container bounding rects (`createMockCanvas`, `createMockContainer`, `createMockBackendHarness`)

**What NOT to Mock:**
- `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/cameraContract.ts`, `src/ui/useVisualizerStore.ts` reducer, and `three` math/scene graph primitives

## Fixtures and Factories

**Test Data:**
- Local synthetic builders and `const` fixtures defined at the top of each test file (`VALID_FOUR_TIER_GRAPH`, `buildSyntheticDocument`, `buildScaleStack`, `makeSyntheticDoc`, `HOSPITALITY_TTL_FIXTURE`)
- Built-in dataset helpers imported directly from `src/ingest/` (`buildHospitalitySampleDocument`, `buildDefaultOntologyStack`, `buildSaasDevOpsStack`)

## Coverage

**Requirements:**
- `@vitest/coverage-v8` (`5.1.1`) installed as devDependency; no coverage threshold or `coverage` script enforced in `package.json` or `scripts/verify.sh`
- Quality gating relies on all 8 verification tiers in `scripts/verify.sh` plus `tsc --noEmit` and `eslint . --max-warnings 0`

## Test Types

**Smoke (`tests/smoke/scaffold.test.ts`):**
- Verifies `ONTOLOGY_TIERS`, `three` primitives, `lumagrid/transforms` resolution, and empty graph validation

**Unit (`tests/unit/` - 9 files):**
- Tests `camera-contract`, `editor-commands`, `editor-history`, `graph-model`, `hospitality-sample`, `plate-layout`, `saas-devops-stack`, `stack-composer`, and `turtle-roundtrip`

**Integration (`tests/integration/` - 5 files):**
- Tests `brand-assets`, `ingest-pipeline` (CLI + temp dir I/O), `pages-site`, `editor-ui`, and `inspector-ui` (React SSR + reducer)

**System (`tests/system/visualizer-e2e.test.ts`):**
- Exercises full user journeys from document ingest and layout through mocked WebGL rendering, pointer click/drag, orientation flip, and inspector state

**Performance (`tests/perf/` - 2 files):**
- `layout-budget.test.ts`: asserts `computeSceneLayout` completes 1,000 nodes / 3,000 edges in `< 100 ms` and 2,500 nodes / 6,000 edges in `< 300 ms`
- `editor-budget.test.ts`: asserts 100 bounded history transactions on 10k nodes / 40k edges preserve structural sharing within budget

**Stress (`tests/stress/navigation-flip.test.ts`):**
- Executes 100 rapid flip/preset transitions and 500 interleaved camera operations, verifying bounds and finite coordinates

**Torture (`tests/torture/webgl-lifecycle.test.ts`):**
- Injects WebGL context loss/restore events, rapid disposal cycles, and event listener leak checks

**Security (`tests/security/` - 2 files):**
- `ingest-bounds.test.ts` and `model-bounds.test.ts`: verifies UTF-8 `maxPayloadBytes`, `maxNodes`/`maxEdges` caps, malformed payload rejection, inert XSS string handling, and `sanitizeExternalUri`

## Verified Command Output

- `bash scripts/verify.sh --quick`: passed (`PASS 23/23 22s`, exit code `0`, covering `lint` plus `smoke` and `unit` stages)

---

*Testing analysis: 2026-12-13*
*Update when test patterns change*
