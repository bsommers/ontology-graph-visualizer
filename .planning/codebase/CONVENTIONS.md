# Coding Conventions

**Analysis Date:** 2026-12-13

## Naming Patterns

**Files:**
- `camelCase` for TypeScript modules and hooks (`src/model/ontologyGraph.ts`, `src/ingest/turtleLoader.ts`, `src/layout/plateTreeLayout.ts`, `src/scene/cameraContract.ts`, `src/ui/useVisualizerStore.ts`)
- `PascalCase` for React components and class-primary modules (`src/App.tsx`, `src/ui/VisualizerShell.tsx`, `src/ui/EditorPanel.tsx`, `src/scene/OntologySceneRenderer.ts`)
- `kebab-case` for test files, scripts, and site scripts (`tests/unit/graph-model.test.ts`, `scripts/verify.sh`, `site-src/md-viewer.ts`)
- `src/index.ts` serves as the single public barrel export

**Functions:**
- `camelCase` for all functions and methods (`validateSceneDocument`, `computeSceneLayout`, `parseTurtleSubset`)
- Prefix predicates/boolean helpers with `is`, `can`, or `has` (`isCrossTierEdge`, `isPointerClick`, `canUndo`)
- Event/callback handlers use `on*` in component props (`onApplyOp`, `onSelectNode`) and `handle*` for DOM/keyboard handlers (`handleVisualizerKeyDown`)

**Variables:**
- `camelCase` for local variables, parameters, and state properties (`plateSpacingY`, `selectedNodeId`)
- `UPPER_SNAKE_CASE` for module-level constants, defaults, and lookup tables (`DEFAULT_MODEL_LIMITS`, `ONTOLOGY_TIERS`, `CLICK_DRAG_THRESHOLD_PX`, `FLIP_ANIMATION_DURATION_MS`)
- No underscore prefix for private members; module-internal helpers remain unexported

**Types:**
- `PascalCase` for interfaces and type aliases, with no `I` prefix (`OntologyNode`, `OntologySceneDocument`, `SceneLayoutResult`, `CameraPose`)
- `readonly` modifiers on interface fields, arrays (`readonly OntologyNode[]`), and `Readonly<Record<...>>` across model, layout, scene, and UI state types
- String union types over TypeScript `enum` (`OntologyTier`, `TreeOrientation`, `NodeKind`, `EdgeRelationKind`)

## Code Style

**Formatting:**
- No Prettier config file; formatting is maintained consistently by hand and checked via TypeScript + ESLint
- 2-space indentation, semicolons required, double quotes (`"..."`) for strings, trailing commas in multiline blocks
- Strict TypeScript flags in `tsconfig.json`: `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`

**Linting:**
- ESLint flat config in `eslint.config.js` using `@eslint/js` recommended, `typescript-eslint` recommended, and `eslint-plugin-react-hooks` recommended rules for `src/**/*.{ts,tsx}` and `site-src/**/*.ts`
- Browser globals for `src/**` and `site-src/**`; Node globals for `tests/**` and `*.config.{ts,js}`
- Zero-warning gate: `pnpm run typecheck` (`tsc --noEmit`) and `pnpm run lint` (`eslint . --max-warnings 0`)

## Import Organization

**Order:**
1. External packages (`react`, `three`, `lumagrid`, `vitest`)
2. Internal modules via relative paths (`../model/...`, `../ingest/...`, `../layout/...`, `../scene/...`)
3. Sibling module imports (`./ontologyGraph`, `./cameraContract`, `./EditorPanel`)

**Grouping:**
- Inline `type` imports (`import { fn, type TypeName } from "..."`) or `import type { ... }` grouped in the same import statement per module
- Unidirectional layer imports enforced by project contract: `src/model/` imports none; `src/ingest/` and `src/layout/` import `model`; `src/scene/` imports `model, layout`; `src/ui/` imports `model, ingest, layout, scene, lumagrid`
- Zero DOM or WebGL imports in `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts`

**Path Aliases:**
- None configured; use relative paths (`../` and `./`) exclusively

## Error Handling

**Patterns:**
- Pure validation, ingest, and mutation APIs return discriminated unions (`{ ok: true, ... } | { ok: false, error, issues }`) rather than throwing (`ParseResult<T>` in `src/ingest/loader.ts`, `EditorMutationResult` in `src/model/editorCommands.ts`, `StackMutationResult` in `src/model/stackComposer.ts`)
- Internal parsers (`parseTurtleSubset` in `src/ingest/turtleLoader.ts`) throw contextual `Error` instances inside lexer/parser helpers and catch at the public entry boundary to return `ParseResult<OntologySceneDocument>`
- Renderer lifecycle guards throw explicit `Error` when browser DOM or WebGL context is unavailable (`src/scene/OntologySceneRenderer.ts`)
- UI store surfaces failures through `state.errorMessage` and `onError` callbacks (`src/ui/useVisualizerStore.ts`)

## Logging

**Framework:**
- No logging framework; `src/` contains zero `console.*` calls
- Only `site-src/md-viewer.ts` calls `console.warn` when catching malformed Mermaid diagram rendering so page rendering degrades gracefully

## Comments

**When to Comment:**
- Concise single-line JSDoc (`/** ... */`) on exported helper functions and public contracts (`slugifyId` in `src/model/stackComposer.ts`, `resolveLumagridTheme` in `src/ui/VisualizerShell.tsx`)
- Inline comments explain non-obvious invariants, coordinate conventions, or ESLint suppressions (`// eslint-disable-line no-control-regex` in `src/ingest/loader.ts`)
- No `TODO` or `FIXME` markers in `src/` or `tests/`

## Function Design

**Size & Parameters:**
- Small pure helper functions for math, ID normalization, and sorting (`compareById`, `sanitizeFinite`, `clamp`)
- Options objects with `Partial<...>` overrides and module-level `DEFAULT_*` constants (`DEFAULT_MODEL_LIMITS`, `DEFAULT_INGEST_LIMITS`, `DEFAULT_LAYOUT_CONFIG`, `DEFAULT_CAMERA_BOUNDS`)

**Return Values:**
- Guard clauses with early returns for invalid/missing inputs (`buildInspectorSummaryData` in `src/ui/NodeInspectorPanel.tsx`)
- Immutable updates returning new objects/arrays and preserving structural sharing in `src/model/editorHistory.ts` and `src/model/editorCommands.ts`

## Module Design

**Exports:**
- Named exports exclusively across all modules, React components, and `src/App.tsx` (no default exports)
- Re-export public symbols and types through `src/index.ts`

---

*Convention analysis: 2026-12-13*
*Update when patterns change*
