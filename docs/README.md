# Documentation Hub

Interactive 3D visualizer and authoring suite for interconnected multi-graph knowledge architectures organized across a 4-tier ontology (`Tier 1` BFO / BFO 2020 -> `Tier 2` Middle/CCO/IAO/SWO/PROV-O/D3FEND -> `Tier 3` Domain -> `Tier 4` Knowledge Graphs), built with TypeScript, React, `lumagrid`, and Three.js.

- **Interactive Showcase & GitHub Pages Docs Viewer:** [docs/index.html](index.html) ([Live Pages Site](https://bsommers.github.io/ontology-graph-visualizer/))
- **Step-by-Step User Manual:** [User Manual (Chapters 1–7)](usermanual/README.md)

## Documentation Index

| Document | Audience | Contents |
| --- | --- | --- |
| [User Manual (Chapters 1–7)](usermanual/README.md) | End Users, Operators, Authors | Guided walkthroughs from install & 3D controls to BFO 2020 stacks, interactive editor/`move-xz` dragging, CLI export, security, and FAQ |
| [Purpose & Threat Model](purpose.md) | Architects, Security Reviewers, Users | Problem statement, 4-tier ontology value, Hospitality & BFO 2020 SaaS/DevSecOps reference stacks, `DEFAULT_INGEST_LIMITS`, XSS/URI/prototype-pollution/WebGL mitigations |
| [System Architecture](architecture.md) | Developers, Contributors | 5-layer unidirectional dependency rules, Node-pure vs Browser/WebGL boundary, `lumagrid` & `RendererAdapter` seams, Mermaid flow/sequence/state diagrams |
| [Running & CLI Reference](running.md) | Operators, Developers, CI | Prerequisites (`Node >=22.0.0`, `pnpm 12.21.0`), install/dev/build commands, `scripts/verify.sh` flags & exit codes, `target/verify/`, `export-ir`, `render-brand-kit.py` |
| [How-To Recipes & Troubleshooting](how-to.md) | End Users, Ontology Authors | Step-by-step recipes (Crown vs Roots, 360° orbit/tilt, themes/shaders, inspection, Tier 1–3 swaps, Tier 4 KGs, Editor/`move-xz` drag, BFO 2020 SaaS stack, export/verify) + troubleshooting |
| [3D & Stack Subsystems Deep Dive](subsystems-3d-and-stack.md) | Graphics & Core Engineers | Quaternion `CameraController`, `plateTreeLayout`, `OntologySceneRenderer` soft-cloud & filament shaders/domes/disposal, `stackComposer`, `editorCommands`, `stackIo` |
| [Visual Diagram Suite](diagrams/README.md) | Everyone | Terminal ASCII (`ascii_architecture.txt`), standalone Mermaid (`.mmd`), and native draw.io XML (`.drawio`) diagrams |
| [Implementation Specification](SPEC.md) | Engineers | Contracts, schemas, interaction surfaces, performance targets, test matrix (`TC-01`–`TC-17`) |
| [ADR 0001: Toolchain & Architecture](adr/0001-toolchain-and-architecture.md) | Architects | Technology choices, rejected alternatives, deferred dependencies (`reagraph`, TanStack), scope boundaries |
| [ADR 0002: Editor Architecture](adr/0002-editor-architecture.md) | Contributors, Architects | Pure command core, 100-step undo/redo history, hybrid editor + `move-xz` drag UI, canonical `stack-1.0.0` & Turtle policy |
| [Editor Research Spike](research/editor-spike.md) | Contributors, Architects | Interactive editor research spike: command model, undo/redo, 3D vs form editing, Turtle/JSON round-tripping, phased plan |
| [Brand & Media Kit](MEDIA_KIT.md) | Maintainers, Designers | Deterministic SVG/PNG logos, subsystem icons, neon-grid examples, wallpapers, vinyl cut stickers, and social media cards |
| [Checkpoint](CHECKPOINT.md) | Contributors | Latest phase summary, recent additions, verified test/build baseline, and next steps |

## Reference Ontology Specifications (Read-Only)

| Specification | Purpose |
| --- | --- |
| [Hospitality Ontology Spec](../spec/hospitality-ontology-spec.md) | Conceptual 4-tier Hospitality, IT & Security ontology architecture and external backend context |
| [Hospitality Ontology Build Spec](../spec/hospitality-ontology-build-spec.md) | Concrete BFO/CCO/Hospitality/IoT-Security classes, SHACL rules, and Tier 4 instance graph definitions used by `buildHospitalitySampleDocument()` |

## Quick Navigation by Goal

- **First time running the app?** Start with [User Manual Chapter 1](usermanual/01-getting-started.md) and [Running & CLI Reference](running.md).
- **Exploring BFO 2020 SaaS/DevSecOps or editing nodes in 3D?** See [User Manual Chapters 3 & 4](usermanual/03-stacks-and-bfo2020-ontologies.md) and [How-To Recipes 8 & 9](how-to.md#recipe-8-interactive-editing-click-to-link-source-tab--move-xz-3d-dragging).
- **Modifying core modules or graphics?** Review [System Architecture](architecture.md), [3D & Stack Subsystems](subsystems-3d-and-stack.md), and [Visual Diagrams](diagrams/README.md).
- **Reviewing bounds and security guarantees?** See [Purpose & Threat Model](purpose.md#threat-model--security-controls).
