# Purpose, Motivation & Threat Model

## Problem Statement

Enterprise knowledge architectures routinely span four distinct abstraction layers: upper formal foundations (BFO), cross-domain middle ontologies (CCO, PROV-O, SOSA), domain schemas and SHACL rules, and interconnected operational Knowledge Graphs (KGs). Inspecting these layers in flat `.ttl` or JSON files hides cross-tier inheritance (`rdfs:subClassOf`), obscures inter-graph bridges across operational silos, and makes it difficult to trace why an operational instance obeys a given domain or upper-foundation constraint.

`ontology-graph-visualizer` solves this by projecting all four tiers onto stacked horizontal plates in an interactive 3D space where users can freely orbit, tilt, filter tiers, invert the vertical hierarchy between **Crown** and **Roots**, edit nodes/edges with `move-xz` plate dragging, and click any node to inspect its properties, constraints, grouped edges, and full cross-tier lineage.

![4-Tier Ontology Architecture and Crown/Roots Elevation](assets/examples/four-tier-saas-architecture.svg)
*Four-tier plate architecture showing the BFO 2020 SaaS/DevSecOps stack, Crown ↔ Roots 450 ms flip geometry, and safety bounds.*

## Why 4-Tier Ontology Visualization Matters

The visualizer organizes every loaded document and modular stack into four canonical tiers (`ONTOLOGY_TIERS` in `src/model/ontologyGraph.ts`):

| Tier | Constant Label | Ontological Role | Examples in Default Stack |
| --- | --- | --- | --- |
| **1** | `Tier 1 - BFO Ontology` | Upper formal categories (ISO/IEC 21838-2) separating continuants, processes, roles, and temporal regions | `bfo:Continuant`, `bfo:MaterialEntity`, `bfo:Process`, `bfo:Role` |
| **2** | `Tier 2 - Middle Tier` | Cross-industry bridge entities (facilities, persons, artifacts, IT/security abstractions) | `cco:Person`, `cco:Facility`, `cco:IoTDevice`, `cco:AccessControlPolicy` |
| **3** | `Tier 3 - Domain Ontologies` | Domain-specific OWL classes, object properties, and SHACL validation shapes | `hosp-domain` (`hosp:Guest`, `hosp:Room`), `iot-sec-domain` (`hosp:SmartLock`, `shacl:HospitalityRules`) |
| **4** | `Tier 4 - Graphs, KGs, schemas, etc` | Interconnected operational Knowledge Graphs, instance records, and event nodes | `hotel-ops`, `smart-building-iot`, `security-network` |

### Why Crown vs. Roots Flipping Matters

Different stakeholders read an ontology tree from opposite directions:

- **Tier 4: Roots (`tier4-roots`, default):** Tier 1 sits at the top (`+1.5 * plateSpacingY`) and Tier 4 KGs anchor the base (`-1.5 * plateSpacingY`), matching classical top-down taxonomic hierarchy views.
- **Tier 4: Crown (`tier4-crown`):** Tier 4 KGs rise to the canopy (`+1.5 * plateSpacingY`) atop Tier 3 domains, Tier 2 bridges, and the Tier 1 foundation trunk (`-1.5 * plateSpacingY`), centering day-to-day operational graphs while keeping formal provenance underneath.

## Hospitality, IT & Security Reference Use Case

The built-in dataset (`buildHospitalitySampleDocument()` in `src/ingest/hospitalitySample.ts`, derived from [Hospitality Ontology Build Spec](../spec/hospitality-ontology-build-spec.md)) demonstrates how three independent operational KGs connect up through domain, middle, and foundation tiers:

1. **`hotel-ops` (Tier 4):** `guest_jane_doe`, `res_8841`, `Room_204`, `Room_205`, `Room_206`, `CheckIn_8841`.
2. **`smart-building-iot` (Tier 4):** `Door_Lock_204`, `Thermostat_204`, `Lighting_204`, `MobileKey_441`.
3. **`security-network` (Tier 4):** `Guest_VLAN_204`, `POS_VLAN`, `BackOffice_VLAN`, `AuditLog_99204`.

Selecting `MobileKey_441` or `Room_204` highlights:
- **Intra-graph** links within a single KG (e.g., `MobileKey_441` -> `Door_Lock_204`),
- **Inter-graph** links bridging Tier 4 KGs (e.g., `hotel-ops` <-> `smart-building-iot` <-> `security-network`), and
- **Cross-tier** links climbing from Tier 4 instances through Tier 3 (`hosp:MobileKey`), Tier 2 (`cco:AuthenticationToken`), and Tier 1 (`bfo:InformationContentEntity`).

## SaaS Cloud, DevSecOps & AI Platform Reference Stack (BFO 2020)

`buildSaasDevOpsStack()` (`src/ingest/saasDevOpsStack.ts`, loadable from **Stack & KGs**) provides a second, production-scale 4-tier stack (`15` subgraphs, `127` nodes, `218` edges, `0` pruned):

1. **Tier 1 (`bfo-2020`):** Basic Formal Ontology 2020 (ISO/IEC 21838-2) with canonical OBO Foundry PURLs (`bfo:BFO_0000001`..`BFO_0000040`).
2. **Tier 2 (Software & Cyber Middle Tiers):** CCO 2.0 (`cco-software-bridge`), IAO & Software Ontology (`iao-swo-middle`), W3C PROV-O (`provo-sdlc-middle`), and UCO + MITRE D3FEND (`uco-d3fend-middle`).
3. **Tier 3 (Domain Ontologies + SHACL Gates):** `cloud-infra-domain`, `cicd-deploy-domain`, `secscan-appsec-domain`, `ops-oncall-domain`, `soc-cirt-domain`, and `saas-dev-vertical`.
4. **Tier 4 (Operational KGs):** `kg-cloud-network` (VPCs, subnets, EKS, Istio, Envoy, Kong), `kg-microservices-ai` (LiteLLM AI Gateway, 3 MCP servers, microservices, tenant portal), `kg-cicd-secscan` (CI `#942`, Semgrep/Trivy, SBOM, Cosign, ArgoCD canary), and `kg-ops-soc-cirt` (SLO, PagerDuty escalation/page, SIEM rule, CIRT case, Envoy/Istio containment).

## Threat Model & Security Controls

The visualizer ingests untrusted user-supplied `.json`, `.stack.json`, and `.ttl` payloads directly in the browser and in Node CLI workflows. Security controls are verified by `tests/security/ingest-bounds.test.ts` and `tests/security/model-bounds.test.ts`.

| Threat / Failure Mode | Impact | Implemented Control | Source Location |
| --- | --- | --- | --- |
| **Oversized payload DoS / OOM** | Browser tab freeze or memory exhaustion before parsing | Pre-read `file.size > DEFAULT_INGEST_LIMITS.maxPayloadBytes` (`10 MiB`) check in UI upload handlers; UTF-8 byte-length check via `TextEncoder` before `JSON.parse()` or Turtle tokenization | `src/ui/VisualizerShell.tsx`, `src/ui/StackManagerPanel.tsx`, `src/ingest/loader.ts`, `src/ingest/turtleLoader.ts`, `src/ingest/stackIo.ts` |
| **Node / edge explosion** | Unbounded array iteration, layout hang, or GPU buffer exhaustion | Default bounds `DEFAULT_INGEST_LIMITS` (`maxPayloadBytes: 10 * 1024 * 1024`, `maxNodes: 10_000`, `maxEdges: 40_000`) and `DEFAULT_MODEL_LIMITS` (`10_000` / `40_000`); O(1) early bailout in Turtle triple parsing and upfront array-length check in `parseJsonIr` and `validateSceneDocument` returning `NODE_LIMIT_EXCEEDED` / `EDGE_LIMIT_EXCEEDED` | `src/ingest/loader.ts`, `src/ingest/turtleLoader.ts`, `src/model/ontologyGraph.ts` |
| **Malicious external URIs (XSS / protocol injection)** | Script execution via `javascript:`, `data:`, `vbscript:`, `file:`, or control characters | `sanitizeExternalUri()` trims input, rejects ASCII control chars (`\u0000-\u001f`, `\u007f`), parses via `URL`, and allows **only** `http:` and `https:`; unsafe URIs render as inert `<span>` text (`data-testid="unsafe-uri-text"`) instead of `<a>` | `src/ingest/loader.ts`, `src/ui/NodeInspectorPanel.tsx` |
| **Untrusted labels/descriptions HTML injection (XSS)** | DOM XSS from `<script>` or `<img onerror=...>` in ontology strings | Zero `dangerouslySetInnerHTML` or raw HTML templates; React renders all node labels, predicates, descriptions, constraints, properties, and URIs strictly as escaped text nodes | `src/ui/NodeInspectorPanel.tsx`, `src/ui/VisualizerShell.tsx`, `src/ui/StackManagerPanel.tsx`, `src/ui/TierAnalyticsPanel.tsx` |
| **Prototype pollution (`__proto__`, `constructor`)** | Corrupting `Object.prototype` via untrusted Turtle predicates or node IDs | Null-prototype dictionaries (`Object.create(null)`) for Turtle node property accumulators and positioned node lookup maps | `src/ingest/turtleLoader.ts`, `src/layout/plateTreeLayout.ts` |
| **WebGL unavailable or `webglcontextlost`** | Blank/crashed UI during GPU reset or headless/restricted browser | Canvas `webglcontextlost` / `webglcontextrestored` listeners pause rendering and surface an accessible alert banner (`role="alert"`) while preserving the React/stack state and inspector panels; missing WebGL degrades gracefully | `src/scene/OntologySceneRenderer.ts`, `src/ui/VisualizerShell.tsx` |
| **GPU resource leaks across reloads/unmounts** | WebGL OOM after repeated dataset loads or stack swaps | Explicit tracking sets (`trackedGeometries`, `trackedMaterials`, `trackedTextures`, `backdropGeometries`, `backdropMaterials`, `backdropTextures`) deterministically disposed on `setDocument()`, `rebuildBackdrop()`, and `dispose()` | `src/scene/OntologySceneRenderer.ts` |
| **Camera `NaN` / gimbal singularity** | Invisible scene or broken raycasting under extreme drags | `CameraController` uses unit quaternion composition (`orientationQuat`), finite input guards (`Number.isFinite`), and clamped bounds (`DEFAULT_CAMERA_BOUNDS`: distance `[40, 3000]`, tilt `[-π, +π]`) | `src/scene/cameraContract.ts` |

## Scope Boundaries

- **In scope:** General-purpose 4-tier ontology 3D visualizer, modular stack composer, bounded client/Node ingestion, and JSON-IR export.
- **Out of scope:** Deploying the FastAPI/Fuseki backend described in [Hospitality Ontology Spec](../spec/hospitality-ontology-spec.md).
- **Read-only specs:** Files under `spec/` must never be modified.
