---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
reviewed: 2026-12-16T20:36:27Z
depth: standard
files_reviewed: 20
files_reviewed_list:
  - eslint.config.js
  - package.json
  - scripts/smoke-webgl-pages.mjs
  - scripts/verify.sh
  - src/index.ts
  - src/layout/plateTreeLayout.ts
  - src/model/searchFilter.ts
  - src/model/stackComposer.ts
  - src/scene/OntologySceneRenderer.ts
  - src/scene/cameraContract.ts
  - src/ui/SearchFilterBar.tsx
  - src/ui/StackManagerPanel.tsx
  - src/ui/VisualizerShell.tsx
  - src/ui/useVisualizerStore.ts
  - tests/integration/inspector-ui.test.tsx
  - tests/system/visualizer-e2e.test.ts
  - tests/torture/webgl-lifecycle.test.ts
  - tests/unit/plate-layout.test.ts
  - tests/unit/search-filter.test.ts
  - tests/unit/stack-composer.test.ts
findings:
  critical: 1
  warning: 5
  info: 6
  total: 12
status: issues_found
---

# Phase 08: Code Review Report

**Reviewed:** 2026-12-16T20:36:27Z
**Depth:** standard
**Files Reviewed:** 20
**Status:** issues_found

## Summary

Reviewed the phase 08 diff (`cfa325c..HEAD`): search/filter and focus jump, Tier 2-4 module reordering, and the browser smoke. Source files were read in context; test files were reviewed from their diffs. The test suite and the smoke were not run.

One input can crash the whole app from the new search code. The other main problems are in the search bar state and in what the smoke actually proves.

CR-01, WR-01, WR-02 and the single-match fact behind WR-04 were reproduced with throwaway probes outside the repository (esbuild bundles, and a Vite build driven by headless Chromium). WR-03 and WR-05 come from reading the code.

## Critical Issues

### CR-01: A `null` or non-string field in a loaded stack bundle crashes the app on the first search

**File:** `src/model/searchFilter.ts:44-46` (callers at `:125`, `:148`; unvalidated source at `src/ingest/stackIo.ts:332-401`)
**Issue:** `matchesQuery` only excludes `undefined` before calling `value.toLowerCase()`. The `Load Stack` path for `stack-1.0.0` bundles does not check node or edge field types (`validateSceneDocument` checks ids, tiers and graph references only). A bundle with `"uri": null` on a node loads successfully and the app works, then `filterSceneEntities` throws `Cannot read properties of null (reading 'toLowerCase')`. It runs inside a `useMemo` during render and there is no error boundary, so the whole UI unmounts and unsaved edits are lost. `null` for an absent URI is ordinary JSON from external generators. Numeric `uri` or `edge.label` values fail the same way.

Reproduced: `saveStackToJson(default)`, set one node `uri` to `null`, `loadStackFromString` returns `ok: true`, then a query of `zzz` throws.
**Fix:**
```ts
function matchesQuery(values: readonly unknown[], needle: string): boolean {
  return values.some(
    (value) => typeof value === "string" && value.toLowerCase().includes(needle),
  );
}
```
Also validate node and edge shapes in the `stack-1.0.0` branch of `loadStackFromString` (reuse `isValidNodeShape` / `isValidEdgeShape` from `loader.ts`), because other consumers call `.trim()` on the same fields.

## Warnings

### WR-01: The result list hides the node that was just jumped to

**File:** `src/ui/SearchFilterBar.tsx:296-311`, with `src/ui/VisualizerShell.tsx:699-707`
**Issue:** `focusNode` puts the target at the centre of the canvas. The list stays open after `Enter`, `Jump to Match`, the arrows or a row click, spans the full column width, and is up to `min(320px, 50vh)` tall. At 1280x720 (the size the smoke uses) the canvas centre is at y=489 and the list covers y=262-583, so the jumped-to node is behind the list. At 1440x900 and 1920x1080 it is not covered in the default layout. The user has to press `Escape` to see what the jump did.
**Fix:** Keep the list off the canvas centre, for example dock it to one side:
```ts
position: "absolute", top: "100%", right: 0, width: "min(320px, 45%)",
```
Alternatively close the list on a row click or `Jump to Match`, and offset the focus target while the list is open. Add a smoke assertion that the canvas centre is outside the list box after a jump.

### WR-02: The current-match index survives changes to the result set

**File:** `src/ui/SearchFilterBar.tsx:62,71,96-99`
**Issue:** `activeIndex` is a position in `jumpTargets` and is reset only by the bar's own inputs. Module reorder, undo/redo, editor edits and loads change `jumpTargets` without resetting it. The highlighted row then silently becomes a different entity, the inspector still shows the old one, and the next step continues from the wrong place. Node targets follow `doc.nodes` order, which follows module order, so reordering (new in this phase) triggers it. Reproduced: the current row was `Jane Doe (guest_jane_doe)`; after moving Tier 4 modules it was `Guest VLAN 204 (Guest_VLAN_204)` with no search interaction.
**Fix:** Store the identity, not the position:
```ts
const [activeKey, setActiveKey] = useState<string | null>(null);
const current = targets.findIndex((t) => `${t.kind}:${t.id}` === activeKey);
```
Set `activeKey` in `step` and in the row `onClick`, and clear it in `restart`.

### WR-03: A predicate filter that leaves the document stays stored and later reactivates

**File:** `src/ui/VisualizerShell.tsx:343-346`, `src/ui/SearchFilterBar.tsx:79`
**Issue:** When the selected predicate disappears (module removal, edge deletion, undo), the shell displays `all` but `state.searchPredicateFilter` keeps the old value. With an empty query, `clearable` is computed from the effective filter, so the clear button is disabled. The select already reads `All Predicates`, so re-choosing it fires no change event. When the predicate returns (redo, re-adding the module) the scene dims again with no user action.
**Fix:** Reset the stored value when it becomes invalid, for example:
```ts
useEffect(() => {
  if (state.searchPredicateFilter !== searchPredicate) {
    dispatch({ type: "SET_SEARCH_PREDICATE_FILTER", predicate: searchPredicate });
  }
}, [state.searchPredicateFilter, searchPredicate, dispatch]);
```

### WR-04: The smoke's jump and cycling checks cannot fail for the behaviour they name

**File:** `scripts/smoke-webgl-pages.mjs:407-423`
**Issue:** The query `vpc-prod-core` matches exactly one target (`node:inst:vpc_prod_core`), so "next and previous keep a current match" passes even if cycling does nothing, and the inspector assertions inside the loop are already true before the click. No check anywhere verifies that a jump moves the camera: `handleSearchJump` calling `focusNode` is not covered by the Node tests either (the system test calls `renderer.focusNode` directly). Deleting line 706 of `VisualizerShell.tsx` would leave the jump checks without an assertion aimed at it.
**Fix:** Take `stableShot` before and after the `Enter` jump from the same selection state and require a difference (for example, select the node, move the camera with a preset, then jump again). Drop the next/previous loop, or run it with a query that has at least two node matches and assert the inspector follows the current row.

### WR-05: A bad `PLAYWRIGHT_MODULE_PATH` is silently ignored

**File:** `scripts/smoke-webgl-pages.mjs:154-175`
**Issue:** If the override path is wrong or fails to import, the error is swallowed and the script uses whatever other Playwright it finds. The run can report `SMOKE PASS` against a different version from the one requested. The Chromium override at `:182-188` fails loudly, so the two are inconsistent.
**Fix:** Handle the override before the fallback loop, and throw if it does not import or exports no `chromium`.

## Info

### IN-01: `/` does not focus search on layouts where it needs Shift

**File:** `src/ui/useVisualizerStore.ts:955-958`
**Issue:** `shiftKey` rejects the event even though `key === "/"` (German, Nordic and other layouts). The user manual documents `Ctrl+K` as the workaround, but the placeholder still advertises `/`.
**Fix:** Test `key === "/"` before the `shiftKey` guard (keep the `altKey`, `ctrlKey` and `metaKey` checks), and update the unit test.

### IN-02: `Enter` that confirms an IME composition triggers a jump

**File:** `src/ui/SearchFilterBar.tsx:118`
**Fix:** Return early when `event.nativeEvent.isComposing`.

### IN-03: A real predicate named `all` collides with the sentinel

**File:** `src/model/searchFilter.ts:40,123,146`; `src/ui/SearchFilterBar.tsx:228-233`
**Issue:** Selecting such a predicate applies no filter and yields two options with the same value.
**Fix:** Use a sentinel that cannot be a predicate, such as the empty string.

### IN-04: Keyboard focus is lost when a move reaches the boundary

**File:** `src/ui/StackManagerPanel.tsx:165-180`
**Issue:** The pressed button becomes `disabled`, so focus falls to `body` and the next key goes to the global camera shortcuts.
**Fix:** Move focus to the opposite arrow of the same row, or use `aria-disabled` with a no-op handler.

### IN-05: Duplicate module ids in a loaded bundle make the second row unmovable

**File:** `src/model/stackComposer.ts:429`
**Issue:** `loadStackFromString` does not require unique module ids. `findIndex` always returns the first, so the second row's buttons move the other module, and React keys collide.
**Fix:** Reject duplicate module ids within a tier at load time.

### IN-06: Minor text and lint scope

**File:** `src/ui/SearchFilterBar.tsx:78`; `eslint.config.js:38-44`
**Issue:** The counter reads `1 matches`. The new ESLint block gives browser globals to every file under `scripts/`, so a stray `window` in a Node-only script is no longer reported.
**Fix:** Pluralise the counter, and limit the block to `scripts/smoke-webgl-pages.mjs`.

---

_Reviewed: 2026-12-16T20:36:27Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
