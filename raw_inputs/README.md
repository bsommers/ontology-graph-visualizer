# Raw Inputs

Read-only source ontologies, schemas, and datasets (`.ttl`, `.owl`, `.shacl.ttl`, `.jsonld`, normalized `.json`) ingested by the visualizer.

## Rules

- **Never commit large datasets or cloned upstream repositories.** Everything in `raw_inputs/` is gitignored except this `README.md`.
- Record upstream provenance (source URL + pinned commit hash or version tag) here or in a small provenance note whenever adding datasets.

## Available Datasets

### 1. Hospitality, IT & Security 4-Tier Ontology (Default)
- Derived from [spec/hospitality-ontology-spec.md](../spec/hospitality-ontology-spec.md) and [spec/hospitality-ontology-build-spec.md](../spec/hospitality-ontology-build-spec.md).
  - Tier 1: Basic Formal Ontology (BFO, ISO/IEC 21838-2)
  - Tier 2: Common Core Ontologies (CCO) enterprise, IT & security bridge
  - Tier 3: Hospitality Tech & Security domain ontology (`hosp-sec`)
  - Tier 4: Live instance knowledge graphs (hotel operations, smart building IoT, network segmentation)

### 2. SaaS Cloud, DevSecOps & AI Platform 4-Tier Ontology (BFO 2020)
- Built from [src/ingest/saasDevOpsStack.ts](../src/ingest/saasDevOpsStack.ts) and exportable to `raw_inputs/` (`stack-1.0.0` JSON + `.ttl`):
  - **Tier 1 (`bfo-2020`):** Basic Formal Ontology 2020 (`http://purl.obolibrary.org/obo/BFO_*`, ISO/IEC 21838-2)
  - **Tier 2 (Software & Cyber Middle Tiers):** Common Core Ontologies (`cco-software-bridge`), Information Artifact Ontology & Software Ontology (`iao-swo-middle`), W3C PROV-O (`provo-sdlc-middle`), Unified Cyber Ontology & MITRE D3FEND (`uco-d3fend-middle`)
  - **Tier 3 (Domain Ontologies + SHACL Gates):** `cloud-infra-domain`, `cicd-deploy-domain`, `secscan-appsec-domain`, `ops-oncall-domain`, `soc-cirt-domain`, `saas-dev-vertical`
  - **Tier 4 (Operational KGs):** `kg-cloud-network` (VPCs, subnets, EKS, Istio, Envoy, Kong), `kg-microservices-ai` (LiteLLM AI gateway, MCP servers, microservices, tenant portal), `kg-cicd-secscan` (Git, CI run, SAST/Trivy, SBOM, Cosign, ArgoCD canary), `kg-ops-soc-cirt` (SLOs, PagerDuty escalation, SIEM rule, CIRT case, Envoy/Istio containment)
- Files generated locally (gitignored):
  - `raw_inputs/saas-cloud-devsecops-4tier.stack.json`
  - `raw_inputs/saas-cloud-devsecops-4tier.ttl`
  - `raw_inputs/tier1-bfo2020.ttl`
  - `raw_inputs/tier2-cco-iao-swo-provo-d3fend.ttl`
  - `raw_inputs/tier3-cloud-cicd-secscan-ops-soc-saas.ttl`
  - `raw_inputs/tier4-vpc-k8s-istio-envoy-mcp-litellm.ttl`
