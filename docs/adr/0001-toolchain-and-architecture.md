# ADR 0001: Toolchain and Architecture

- **Status:** Accepted
- **Date:** 2026-11-24

## Decision

Build `ontology-graph-visualizer` as a browser-based interactive 3D web application using:

- **Language & Build:** TypeScript (`5.9.3`), Vite (`8.3.8`), `pnpm` (`12.21.0`)
- **UI & Widget Composition:** React (`19.3.1`) + [`lumagrid`](https://github.com/bsommers/lumagrid) (`0.1.1`)
- **3D Scene Rendering:** Three.js (`0.187.0`)
- **Verification:** Vitest (`5.1.1`), ESLint (`10.15.0`) + `typescript-eslint` (`8.74.0`), and `scripts/verify.sh`

## Rationale

1. **Interactive 3D Multi-Graph Navigation:** Visualizing 4 vertical ontology tier plates with animated crown/root flipping, free 3-space rotation/zoom/pan/tilt, and raycast node picking requires real-time WebGL rendering (`Three.js`) paired with reactive detail panels.
2. **Composable Themeable Panels:** `lumagrid` provides `ThemeProvider` (`dark`, `light`, `neon`), `WidgetContainer`, pure `lumagrid/transforms`, and a `ChartPlugin` seam so node detail inspectors and tier analytics integrate cleanly without bespoke UI plumbing.
3. **Pure Logic Isolation:** Keeping `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts` free of DOM/WebGL imports lets Vitest verify graph invariants, layouts, and camera math in Node in milliseconds.

## Strongest Rejected Alternatives

- **Python-only static WebGL/Plotly export:** Lacks responsive interactive 3D picking, animated crown-vs-roots tree flipping, and composable React inspector widgets.
- **Rust / Bevy native or WASM app:** Higher build and WASM interop overhead for rapid graph UI and `lumagrid` widget iteration.

## Deferred Optional Dependencies

No speculative packages are installed in the initial scaffold:

- **`reagraph` (`reagraph.dev`):** Deferred; can be integrated behind a `RendererAdapter` seam in `src/scene/` if specialized force/tree layouts are needed alongside Three.js.
- **TanStack (`@tanstack/react-router`, `@tanstack/react-query`):** Deferred until multi-route views or live SPARQL endpoint polling are required.

## Scope Boundary

This repository builds a **general-purpose 4-tier ontology 3D visualizer**. The Hospitality, IT & Security 4-tier ontology in `spec/hospitality-ontology-spec.md` and `spec/hospitality-ontology-build-spec.md` serves as the first reference dataset; the FastAPI/Fuseki semantic backend described in `spec/` is out of scope for this repository.
