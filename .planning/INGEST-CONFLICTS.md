## Conflict Detection Report

### BLOCKERS (0)

None.

### WARNINGS (0)

None.

### INFO (2)

[INFO] Backend scope superseded by ADR 0001 and SPEC
  Found: spec/hospitality-ontology-spec.md describes a Python FastAPI, Apache Jena Fuseki, pyshacl, and Redis Streams backend.
  Note: docs/adr/0001-toolchain-and-architecture.md, docs/SPEC.md, and rebuild-spec.md explicitly scope this repository to the client-side 3D TypeScript/React/Three.js visualizer and treat spec/ as a read-only reference dataset. Auto-resolved via ADR > SPEC > DOC precedence.

[INFO] Phase 3 XZ-only dragging promoted from deferred to implemented
  Found: docs/adr/0002-editor-architecture.md originally deferred Phase 3 XZ dragging behind Phase 1-2 sign-off and subsequently recorded authorization and implementation (manualOffsets + move-xz pointer tool mode).
  Note: No contradiction; ADR 0002 and docs/CHECKPOINT.md agree on the current implemented state.
