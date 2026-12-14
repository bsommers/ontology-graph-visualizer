# Ingest Synthesis

**Date:** 2026-12-13
**Precedence Applied:** ADR > SPEC > PRD > DOC

## Sources Synthesized

1. `docs/adr/0001-toolchain-and-architecture.md` [ADR] — Toolchain (`TypeScript 5.9.3`, `Vite 8.3.8`, `React 19.3.1`, `lumagrid 0.1.1`, `Three.js 0.187.0`, `Vitest 5.1.1`, `ESLint 10.15.0`), 5-layer pure-logic boundary, deferred optional dependencies (`reagraph`, TanStack), out-of-scope Fuseki/FastAPI server.
2. `docs/adr/0002-editor-architecture.md` [ADR] — Pure command core (`editorCommands.ts`), bounded immutable undo/redo (`editorHistory.ts`, `maxDepth = 100`), `EditorPanel.tsx` + Click-to-Link + Source editor + authorized Phase 3 `move-xz` drag (`manualOffsets`), `"stack-1.0.0"` canonical JSON, opt-in `ogv:` Turtle metadata, Tier 1–2 unlock guard, delete-impact confirmation.
3. `docs/SPEC.md` [SPEC] — Core 4-tier graph IR, deterministic vertical plate layout & 450 ms cubic Crown ↔ Roots flip, 360° quaternion `CameraController`, `<= 4 px` click threshold, `TC-01`–`TC-17` verification matrix, threat model.
4. `rebuild-spec.md` [SPEC] — Clean-room rebuild contract, verification runner `scripts/verify.sh`, `spec/` read-only invariant.
5. `spec/hospitality-ontology-build-spec.md` [SPEC] — Concrete 4-tier Hospitality, Smart Building IoT & Cybersecurity dataset definitions.
6. `spec/hospitality-ontology-spec.md` [DOC] — Conceptual 4-tier reference context (backend components excluded per ADR 0001 / `docs/SPEC.md`).

## Locked Decisions & Constraints

- Unidirectional imports: `model` -> none; `ingest`/`layout` -> `model`; `scene` -> `model, layout`; `ui` -> `model, ingest, layout, scene, lumagrid`.
- Keep `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/cameraContract.ts`, and `src/scene/rendererAdapter.ts` free of DOM/WebGL imports.
- Never modify files under `spec/`. Never commit large data to `raw_inputs/` or generated artifacts to `output/`.
- Keep `typescript` pinned at `5.9.3` for `typescript-eslint@8.74.0` compatibility.
- Zero-warning gate: `tsc --noEmit` and `eslint . --max-warnings 0`.
