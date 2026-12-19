# Milestones

## v1.2 Platform & UX Expansion (Shipped: 2026-12-18)

**Phases completed:** 1 phases, 5 plans, 9 tasks

**Key accomplishments:**
- Viewport header search over nodes and edges with tier and predicate filters, dimming of non-matches, a capped result list, match cycling, keyboard shortcuts and a renderer loading fallback.
- Tier 2-4 modules can be moved up or down in the Stack panel, the 3D plates follow the declared order, and Undo/Redo restore it.
- One command drives headless Chromium (SwiftShader WebGL) through the built visualizer and the Pages docs, with 23 checks, no new packages and no downloads.
- A `stack-1.0.0` bundle with null optional fields now loads and searches safely, and wrong-typed nodes, edges and links are refused at load with an error naming the module, array and index (CR-01, I1).

---

Known verification overrides: 1 newly acknowledged, 0 carried forward (see STATE.md Deferred Items). Closed without a milestone audit; Phase 8 re-verified passed 31/31.
