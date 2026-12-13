---
status: COMPLETE — BFO 2020 & SaaS/Cloud/DevSecOps/AI 4-tier ontology stack, catalog presets, raw_inputs exports, and UI switcher verified and merged to main
next: `bash scripts/verify.sh --quick`
---

# Checkpoint — Ontology Graph Visualizer — 2026-12-13

**Status:** COMPLETE — BFO 2020 + CCO/IAO/SWO/PROV-O/UCO/D3FEND + Cloud/CI-CD/SecScan/Ops/SOC-CIRT/SaaS + VPC/K8s/Istio/Envoy/MCP/LiteLLM 4-tier ontology stack verified (`PASS 22/22 16s`, clean production build, headless Chrome SwiftShader WebGL check passed with `0` errors) and merged to `main`  
**Branch / Sync:** `main` (`bsommers/ontology-graph-visualizer`)

## Done (with evidence)
- **Soft-Cloud Shaders & Halo (`PR #1` → `44d01c4`):** Soft-cloud GLSL shaders, `plateHalo`, and `NormalBlending`/`AdditiveBlending` theme switching in `OntologySceneRenderer.ts`.
- **Phase 4 Polish (`PR #2` → `bd8b1e8`):** `scripts/export-ir.ts` stack-bundle CLI support, Three.js dynamic chunk splitting (`three-core`, `three-engine`, `vendor-react`), and refreshed `docs/architecture.md` + `docs/diagrams/*`.
- **BFO 2020 & SaaS/Cloud/DevSecOps/AI 4-Tier Ontology Stack (`feat/saas-devops-bfo2020-ontologies`):**
  - `src/ingest/saasDevOpsStack.ts`: Built a 15-subgraph, 127-node, 218-edge (`0` pruned) 4-tier ontology stack:
    - **Tier 1 (`bfo-2020`):** BFO 2020 (ISO/IEC 21838-2) with canonical OBO PURLs (`bfo:BFO_0000001`..`BFO_0000040`).
    - **Tier 2 (`cco-software-bridge`, `iao-swo-middle`, `provo-sdlc-middle`, `uco-d3fend-middle`):** CCO 2.0, IAO & Software Ontology (SWO), W3C PROV-O, and UCO & MITRE D3FEND.
    - **Tier 3 (6 domain modules + SHACL gates):** `cloud-infra-domain`, `cicd-deploy-domain`, `secscan-appsec-domain`, `ops-oncall-domain`, `soc-cirt-domain`, `saas-dev-vertical`.
    - **Tier 4 (4 operational KGs):** `kg-cloud-network` (VPCs, subnets, EKS, Istio, Envoy, Kong API gateway), `kg-microservices-ai` (LiteLLM AI gateway, 3 MCP servers, microservices, tenant portal), `kg-cicd-secscan` (Git, CI run, SAST/Trivy, SBOM, Cosign, ArgoCD canary), `kg-ops-soc-cirt` (SLO, PagerDuty escalation/page, SIEM rule, CIRT case, Envoy/Istio containment).
  - `src/ingest/ontologyCatalog.ts`, `src/ui/StackManagerPanel.tsx`, `src/ingest/stackIo.ts`, `src/ingest/turtleLoader.ts`, `src/index.ts`: Added `ONTOLOGY_STACK_PRESETS`, catalog entries for all new Tier 1–3 modules, canonical Turtle `@prefix` IRIs, heuristic prefix mappings, and a one-click `Load SaaS Cloud, DevSecOps & AI (BFO 2020)` preset button in `StackManagerPanel`.
  - `raw_inputs/` (gitignored locally, indexed in `raw_inputs/README.md`): Exported and validated `saas-cloud-devsecops-4tier.stack.json`, `saas-cloud-devsecops-4tier.ttl`, and 4 per-tier `.ttl` modules (`tier1-bfo2020.ttl`, `tier2-cco-iao-swo-provo-d3fend.ttl`, `tier3-cloud-cicd-secscan-ops-soc-saas.ttl`, `tier4-vpc-k8s-istio-envoy-mcp-litellm.ttl`).
  - `tests/unit/saas-devops-stack.test.ts` & `tests/integration/inspector-ui.test.tsx`: Verified composition, validation, BFO 2020 PURLs, cross-tier lineage, JSON/Turtle round-trip, finite 3D layout, and UI preset button.
- **Verification:**
  - `bash scripts/verify.sh && pnpm run build` → `PASS 22/22 16s`, clean `vite build` (`273ms`, `0` warnings)
  - Live headless Chrome SwiftShader WebGL check clicking `Stack & KGs` → `Load SaaS Cloud, DevSecOps & AI (BFO 2020)` → `Analytics` → canvas rendered (`564x634`) with `0` console/page errors

## Working Tree & Background Processes
- Clean after PR merge; no background servers or daemons running.

## Next steps (exact commands, in order)
1. `bash scripts/verify.sh --quick` (confirm green baseline in fresh session)
