# Documentation Hub

Interactive 3D visualizer for interconnected multi-graph knowledge architectures organized across a 4-tier ontology (`Tier 1` BFO -> `Tier 2` Middle/CCO -> `Tier 3` Domain -> `Tier 4` Knowledge Graphs), built with TypeScript, React, `lumagrid`, and Three.js.

## Documentation Index

| Document | Audience | Contents |
| --- | --- | --- |
| [Purpose & Threat Model](purpose.md) | Architects, Security Reviewers, Users | Problem statement, 4-tier ontology value, Hospitality/IT/Security reference case, `DEFAULT_INGEST_LIMITS`, XSS/URI/prototype-pollution/WebGL mitigations |
| [System Architecture](architecture.md) | Developers, Contributors | 5-layer unidirectional dependency rules, Node-pure vs Browser/WebGL boundary, `lumagrid` & `RendererAdapter` seams, Mermaid flow/sequence/state diagrams |
| [Running & CLI Reference](running.md) | Operators, Developers, CI | Prerequisites (`Node >=22.0.0`, `pnpm 12.21.0`), install/dev/build commands, `scripts/verify.sh` flags & exit codes, `target/verify/`, `export-ir.ts`, `render-brand-kit.py` |
| [How-To Recipes & Troubleshooting](how-to.md) | End Users, Ontology Authors | 7 step-by-step recipes (Crown vs Roots, 360° orbit/tilt, themes & backdrops, node inspection, swapping Tier 1–3 modules, Tier 4 KG authoring, export/verify) + troubleshooting matrix |
| [3D & Stack Subsystems Deep Dive](subsystems-3d-and-stack.md) | Graphics & Core Engineers | Quaternion `CameraController`, `plateTreeLayout` (Mulberry32 packing & cubic Béziers), `OntologySceneRenderer` shaders/domes/disposal, `stackComposer` & `stackIo` |
| [Visual Diagram Suite](diagrams/README.md) | Everyone | Terminal ASCII (`ascii_architecture.txt`), standalone Mermaid (`.mmd`), and native draw.io XML (`.drawio`) diagrams |
| [Implementation Specification](SPEC.md) | Engineers | Contracts, schemas, interaction surfaces, performance targets, test matrix (`TC-01`–`TC-17`) |
| [ADR 0001: Toolchain & Architecture](adr/0001-toolchain-and-architecture.md) | Architects | Technology choices, rejected alternatives, deferred dependencies (`reagraph`, TanStack), scope boundaries |
| [Brand & Media Kit](MEDIA_KIT.md) | Maintainers, Designers | Deterministic SVG/PNG logos, subsystem icons, wallpapers, vinyl cut stickers, and social media cards |
| [Checkpoint](CHECKPOINT.md) | Contributors | Latest phase summary, recent additions, verified test/build baseline, and next steps |
| [research/editor-spike.md](research/editor-spike.md) | Contributors, architects | Interactive editor research spike: command model, undo/redo, 3D vs form editing, Turtle/JSON round-tripping, validation, phased plan |
| [adr/0002-editor-architecture.md](adr/0002-editor-architecture.md) | Contributors, architects | Proposed ADR for pure command core, bounded history, hybrid editor UI, and canonical format strategy |

## Reference Ontology Specifications (Read-Only)

| Specification | Purpose |
| --- | --- |
| [Hospitality Ontology Spec](../spec/hospitality-ontology-spec.md) | Conceptual 4-tier Hospitality, IT & Security ontology architecture and external backend context |
| [Hospitality Ontology Build Spec](../spec/hospitality-ontology-build-spec.md) | Concrete BFO/CCO/Hospitality/IoT-Security classes, SHACL rules, and Tier 4 instance graph definitions used by `buildHospitalitySampleDocument()` |

## Quick Navigation by Goal

- **First time running the app?** Start with [Running & CLI Reference](running.md) and [Recipe 1](how-to.md#recipe-1-explore-the-default-hospitality-4-tier-stack).
- **Swapping ontologies or building Tier 4 KGs?** See [Recipes 5 & 6](how-to.md#recipe-5-load-or-swap-tier-13-ontology-modules).
- **Modifying core modules or graphics?** Review [System Architecture](architecture.md), [3D & Stack Subsystems](subsystems-3d-and-stack.md), and [Visual Diagrams](diagrams/README.md).
- **Reviewing bounds and security guarantees?** See [Purpose & Threat Model](purpose.md#threat-model--security-controls).
- **Reviewing the upcoming editor architecture & research spike?** See [research/editor-spike.md](research/editor-spike.md) and [adr/0002-editor-architecture.md](adr/0002-editor-architecture.md).
