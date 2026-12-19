# Phase 8: Search/Filter Bar, Module Reordering & Automated WebGL Smoke - Pattern Map

**Mapped:** 2026-12-16
**Files analyzed:** 16 (3 new, 13 modified)
**Analogs found:** 15 / 16 (the HTTP server + browser driver portion of the smoke script has none)

## File Classification

| File | New/Mod | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|---|
| `src/model/searchFilter.ts` | new | utility (model) | transform | `src/model/ontologyGraph.ts` `getNodeDetail`; `stackComposer.ts` type style | role-match |
| `tests/unit/search-filter.test.ts` | new | test | transform | `tests/unit/stack-composer.test.ts` | role-match |
| `scripts/smoke-webgl-pages.mjs` | new | test script | batch / request-response | `scripts/run-export-ir.mjs` | partial |
| `src/index.ts` | mod | barrel | - | itself | exact |
| `src/scene/cameraContract.ts` | mod | model type | transform | `SelectionState` itself | exact |
| `src/scene/OntologySceneRenderer.ts` | mod | renderer | event-driven | `applySelectionStyles` itself | exact |
| `src/layout/plateTreeLayout.ts` | mod | layout | transform | `collectBucketsByTier` itself | exact |
| `src/model/stackComposer.ts` | mod | model | CRUD | `removeTierModule` | exact |
| `src/ui/useVisualizerStore.ts` | mod | store | event-driven | `REMOVE_MODULE`, `UNDO` cases | exact |
| `src/ui/StackManagerPanel.tsx` | mod | component | request-response | Tier 2-4 module rows | exact |
| `src/ui/VisualizerShell.tsx` | mod | component | event-driven | `move-xz-banner`, keydown effect | role-match |
| `package.json` | mod | config | - | `export-ir` script entry | exact |
| `scripts/verify.sh` | mod (optional) | config | batch | its own arg `case` | exact |
| `eslint.config.js` | mod | config | - | tests `globals.node` block | exact |
| `tests/unit/{plate-layout,stack-composer}.test.ts` | mod | test | - | themselves | exact |
| `tests/integration/inspector-ui.test.tsx` (and `tests/system/visualizer-e2e.test.ts`) | mod | test | - | themselves | exact |

## Pattern Assignments

### `src/model/searchFilter.ts` (utility, transform)

**Imports** (model may import only model; analog `src/model/stackComposer.ts` lines 1-10):
```typescript
import {
  validateSceneDocument,
  type NodeKind,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  ...
} from "./ontologyGraph";
```
**Core** (`ontologyGraph.ts` lines 439-453): named export, pure, `doc` first, build a `Map` for node lookup.
```typescript
export function getNodeDetail(
  doc: OntologySceneDocument,
  nodeId: string,
): NodeDetailSnapshot | null {
  const nodeMap = new Map<string, OntologyNode>();
  for (const candidate of doc.nodes) {
    nodeMap.set(candidate.id, candidate);
  }
```
Use `readonly` fields and `readonly string[]` results. Matching logic itself follows RESEARCH.md section 1 (`toLowerCase().includes`, no `RegExp`). There is no existing search code.

### `src/index.ts` (barrel)
Paired value and type re-exports per module (the `./model/stackComposer` block):
```typescript
export {
  ...
  removeTierModule,
  ...
} from "./model/stackComposer";
export type { ..., StackMutationResult } from "./model/stackComposer";
```

### `src/scene/cameraContract.ts` + `OntologySceneRenderer.ts`

`SelectionState` (cameraContract.ts, about lines 64-70). Add the two fields as optional:
```typescript
export interface SelectionState {
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly visibleGraphIds: readonly string[] | "all";
  readonly orientation: TreeOrientation;
}
```
`applySelectionStyles` (renderer, from line 2563). Merge the new ID sets into these, after the `selectedNodeId` block:
```typescript
const highlightedNodes = new Set<string>();
const highlightedEdges = new Set<string>();
let hasActiveSelection = false;
if (this.currentDoc && this.selection.selectedNodeId) {
  const detail = getNodeDetail(this.currentDoc, this.selection.selectedNodeId);
  if (detail) { hasActiveSelection = true; highlightedNodes.add(detail.node.id); ...
```
`focusNode` (line 1515) is reused unchanged. It returns `false` if disposed or the node is unknown.

Note: with a selected node, its neighbourhood is already in `highlightedNodes`, so a union would also keep neighbours undimmed during search. The planner should decide whether search sets replace or union with that neighbourhood.

### `src/layout/plateTreeLayout.ts`

Lines 319-322 are the override to remove for declared graphs:
```typescript
for (const tier of TIERS) {
  const buckets = Array.from(byTier[tier].values()).sort((a, b) =>
    compareStringId(a.graphId, b.graphId),
  );
```
The declared loop above it (`for (const graph of doc.graphs)`) already inserts into the `Map` in order. Capture the declared IDs there. `compareStringId` is at line 137. Keep the node sort at line 324.

Gravity tie-break (about lines 1053-1073):
```typescript
if (massB !== massA) { return massB - massA; }
return compareStringId(a.graphId, b.graphId);   // replace with declared-index compare
```

### `src/model/stackComposer.ts` `reorderTierModule`

**Per-tier immutable update** (`removeTierModule`, lines 383-405):
```typescript
export function removeTierModule(
  stack: OntologyStackState, tier: 2 | 3 | 4, moduleId: string,
): OntologyStackState {
  if (tier === 2) {
    return { ...stack, tier2Middle: stack.tier2Middle.filter((m) => m.id !== moduleId) };
  }
  if (tier === 3) { ...tier3Domains... }
  return { ...stack, tier4Graphs: stack.tier4Graphs.filter((m) => m.id !== moduleId) };
}
```
**Result type** (lines 70-76), for the failure path:
```typescript
export type StackMutationResult =
  | { readonly ok: true; readonly stack: OntologyStackState }
  | { readonly ok: false; readonly error: string; readonly issues?: readonly ValidationIssue[] };
```
Add a `/** ... */` doc comment, as on the other exports.

### `src/ui/useVisualizerStore.ts`

**Action union** (line 91 onwards):
```typescript
| { readonly type: "REMOVE_MODULE"; readonly tier: 2 | 3 | 4; readonly moduleId: string }
```
**Stack case** (lines 556-561) plus the error guard used by `CREATE_KG` (line 562 onwards):
```typescript
case "REMOVE_MODULE": {
  const nextStack = removeTierModule(state.stack, action.tier, action.moduleId);
  return applyStackUpdate(state, nextStack, {
    label: `Remove Tier ${action.tier} module "${action.moduleId}"`,
  });
}
// CREATE_KG:
if (!res.ok) { return { ...state, errorMessage: res.error }; }
```
**No-op** (`UNDO`, line 636): `return state;`.

**Search state:** add readonly fields to `VisualizerState` (line 59) and defaults in `createInitialVisualizerState` (line 295). Reset them in `SET_DOCUMENT` (line 504) and `RESET_VIEW`:
```typescript
case "RESET_VIEW":
  return { ...state, selectedNodeId: null, hoveredNodeId: null,
    visibleTiers: { ...DEFAULT_VISIBLE_TIERS }, visibleGraphIds: "all", cameraPreset: "isometric" };
```
`LOAD_STACK` and `RESET_DEFAULT_STACK` go through `applyStackUpdate(..., { clearSelection: true })` (line 241). Reset the search fields in those cases, not in `applyStackUpdate`, so reorder and undo do not wipe the filter.

`Ctrl+K` caution: `handleVisualizerKeyDown` returns `false` for unhandled ctrl/meta keys, so handle `/` and `Ctrl+K` in the Shell listener after its editable-target guard.

### `src/ui/StackManagerPanel.tsx`

**Props** (lines 31-52): `readonly onRemoveTierModule: (tier: 2 | 3 | 4, moduleId: string) => void;`. Make `onReorderTierModule` optional, or update the test fixture at `inspector-ui.test.tsx` lines 425-438.

**Button style** (lines 128-137):
```typescript
const buttonStyle = {
  padding: "4px 8px", fontSize: "11px", fontWeight: 600, borderRadius: "4px",
  border: `1px solid ${theme.surface.border}`, background: "transparent",
  color: theme.text.primary, cursor: "pointer",
};
```
**Module row** (Tier 2, about lines 432-448; repeated for Tier 3 at about 487 and Tier 4 at about 544):
```tsx
{stack.tier2Middle.map((mod) => (
  <div key={mod.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}>
    <span>{mod.name} ({mod.nodes.length})</span>
    <button type="button" style={buttonStyle} onClick={() => onRemoveTierModule(2, mod.id)}>Remove</button>
  </div>
))}
```
Add `(mod, idx)`. The name span needs `flex: 1; minWidth: 0` with ellipsis (UI-SPEC long-text). Group the buttons with a 4px gap. `aria-label`, `title` and `disabled` copy come from UI-SPEC. `12px`/`11px` and weight `700` are existing values; new controls follow UI-SPEC (12px/600).

### `src/ui/VisualizerShell.tsx`

**Wiring** (line 1272 onwards):
```tsx
onRemoveTierModule={(tier, moduleId) => dispatch({ type: "REMOVE_MODULE", tier, moduleId })}
```
**Select and focus jump** (lines 1333-1337):
```tsx
selectNode(nodeId);
if (nodeId) { rendererRef.current?.focusNode(nodeId); }
```
**Renderer selection:** `setSelection` is called twice, at mount (about line 395) and in an effect (about line 510). Both need the highlight IDs, and `latestMountContextRef` and the dependency arrays must include them. A `useMemo` over `filterSceneEntities` can supply them.

**Editable-target guard** (keydown effect, about lines 540-550):
```typescript
if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) { return; }
```
The existing `Escape` handling for link-pick/move-xz lives in this path, so the input's own `onKeyDown` must handle `Escape`.

**Viewport section** (lines 1344-1492): the section is `position: "relative"`, and the overlays are absolute at `top: 12px`. The canvas container is:
```tsx
<div ref={viewportRef} data-testid="ontology-viewport" style={{ width: "100%", height: "100%", minHeight: 0 }} />
```
Adding a header strip as a flex sibling would leave the absolute overlays (`top: 12px`, relative to the section) on top of the strip. Wrap the overlays and the viewport in a new `position: "relative"; flex: 1; minHeight: 0` div below the strip. This is required to meet the UI-SPEC no-overlap rule, and RESEARCH.md does not mention it.

**Strip surface and buttons:** copy the banner tokens (`activeTheme.surface.surface`, `surface.border`, `text.primary`) and `toolbarToggleStyle(active, accent, activeTheme)` (line 108).

### `scripts/smoke-webgl-pages.mjs`

**Analog:** `scripts/run-export-ir.mjs` (ESM, explicit `node:` imports, repo root, `process.exitCode`, `finally` cleanup):
```javascript
import process from "node:process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  ...
  process.exitCode = code;
} catch (err) {
  const detail = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Export failed: ${detail}\n`);
  process.exitCode = 1;
} finally {
  await server.close();
}
```
Server, browser resolution and assertions follow RESEARCH.md section 3. Existing test IDs: `visualizer-alert-banner`, `toolbar-undo` (Shell line 1061), `load-preset-${preset.id}` (StackManagerPanel line 355).

### Config

- `package.json`: add `"smoke:webgl": "node scripts/smoke-webgl-pages.mjs"` beside `"export-ir": "node scripts/run-export-ir.mjs"`.
- `eslint.config.js`: extend `files: ["tests/**/*.{ts,tsx}", "*.config.{ts,js}"]` with `globals.node` to `scripts/**/*.{js,mjs,ts}`. Code passed to `page.evaluate` also uses browser globals, so add `globals.browser` for the smoke script if needed.
- `scripts/verify.sh`: a flag goes in the `case "$1" in` loop (e.g. `--quick) mode=tier; ...; shift ;;`). Update the header usage comment, which `sed -n '2,18p'` prints.

### Tests

- `tests/unit/search-filter.test.ts`: same header as `stack-composer.test.ts` (`import { describe, expect, it } from "vitest";`, relative `../../src/...` imports, fixtures such as `buildDefaultOntologyStack()` plus `composeStack`).
- `plate-layout.test.ts`: reuse `buildMultiSubgraphDoc()` (line 17 onwards).
- `inspector-ui.test.tsx`: reducer assertions via `createInitialVisualizerState` / `visualizerReducer`, SSR via `renderToStaticMarkup` in `<ThemeProvider theme={darkTheme}>` (lines 372-445). `createFakeRenderer()` is at line 30.

## Shared Patterns

| Pattern | Source | Apply to |
|---|---|---|
| Layering (`model` imports nothing; no DOM in model/layout/cameraContract) | `AGENTS.md` | searchFilter, stackComposer, layout |
| Stack mutation through `applyStackUpdate` (compose, history, warnings) | `useVisualizerStore.ts` line 241 | reorder |
| Errors as `errorMessage` in state, not throws | `CREATE_KG` case | store, reorder |
| Theme tokens via `useTheme()` / `activeTheme`, inline styles | `StackManagerPanel.tsx` 108-137 region | search bar, reorder buttons |
| Text rendered as JSX nodes only | all `src/ui/` rows | search dropdown |

## No Analog Found

| Item | Reason |
|---|---|
| Static `node:http` server and Playwright driver in the smoke script | No HTTP server or browser automation in the repo |
| Search dropdown UI (within `VisualizerShell.tsx`) | No existing combobox or result list; use UI-SPEC |

## Metadata

**Search scope:** `src/`, `scripts/`, `tests/`, root config. All analogs are git-tracked. Line numbers marked "about" are approximate.
