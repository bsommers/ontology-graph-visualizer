# Chapter 3: Built-in Stacks, BFO 2020 & Modular Composition

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Built-in 4-Tier Stack Presets](#built-in-4-tier-stack-presets)
- [BFO 2020 & SaaS DevSecOps Ontology Breakdown](#bfo-2020--saas-devsecops-ontology-breakdown)
- [Swapping Tier 1–3 Modules & Uploading Custom Files](#swapping-tier-13-modules--uploading-custom-files)
- [Reordering Modules](#reordering-modules)

## Built-in 4-Tier Stack Presets

Open the **`Stack & KGs`** tab in the left sidebar (`StackManagerPanel`):

1. **Hospitality, IT & Security (Default):** `bfo-core` + `cco-bridge` + `hosp-domain`/`iot-sec-domain` + `hotel-ops`, `smart-building-iot`, `security-network`.
2. **SaaS Cloud, DevSecOps & AI (`Load SaaS Cloud, DevSecOps & AI (BFO 2020)`):** Loads `buildSaasDevOpsStack()` (`15` subgraphs, `127` nodes, `218` edges, `0` pruned edges).

## BFO 2020 & SaaS DevSecOps Ontology Breakdown

| Tier | Module IDs | Contents |
| --- | --- | --- |
| **Tier 1** | `bfo-2020` | 18 BFO 2020 (ISO/IEC 21838-2) classes using canonical OBO Foundry PURLs (`bfo:BFO_0000001`..`BFO_0000040`), `owl:disjointWith`, `realizes`, and `bearer of`. |
| **Tier 2** | `cco-software-bridge`, `iao-swo-middle`, `provo-sdlc-middle`, `uco-d3fend-middle` | Common Core Ontologies (`Artifact`, `Facility`, `Agent`, `ICE`, `Act`), IAO & Software Ontology (`SWO_0000001`..`1100075`), W3C PROV-O (`Entity`, `Activity`, `SoftwareAgent`), and UCO + MITRE D3FEND (`ObservableObject`, `Detection`, `Isolation`). |
| **Tier 3** | `cloud-infra-domain`, `cicd-deploy-domain`, `secscan-appsec-domain`, `ops-oncall-domain`, `soc-cirt-domain`, `saas-dev-vertical` | Domain classes + SHACL policy shapes (`ZeroTrustNetworkPolicy`, `ReleaseProvenanceGate`, `CriticalCVEBlockPolicy`, `OnCallEscalationRule`, `CIRTContainmentPlaybook`). |
| **Tier 4** | `kg-cloud-network`, `kg-microservices-ai`, `kg-cicd-secscan`, `kg-ops-soc-cirt` | Live VPCs, DMZ/app/AI subnets, EKS cluster, Istio mesh, Envoy proxy, Kong API Gateway, LiteLLM AI Gateway, 3 MCP servers, CI run `#942` + Semgrep/Trivy/Cosign/ArgoCD, PagerDuty Sev-1 escalation, SIEM alert `#704`, and CIRT containment. |

## Swapping Tier 1–3 Modules & Uploading Custom Files

- Use **`Mode: append`** or **`Mode: replace`** under Tier 2 or Tier 3 to add or swap catalog modules (`PROV-O`, `SOSA`, `CCO Software`, `IAO & SWO`, `UCO & D3FEND`, `Healthcare`, `Supply Chain`, `Cloud Infra`, `CI/CD`, `SecScan`, `Ops On-Call`, `SOC/CIRT`, `SaaS Vertical`) or upload `.ttl` / `.json` files.
- Expand **`Advanced: Tier 1 Upper Foundation`** to swap between `bfo-core`, `dolce-lite`, and `bfo-2020`.
- Ready-to-load `.stack.json` and `.ttl` files can be generated into `raw_inputs/` (see `raw_inputs/README.md`).

**Loading rules for `.stack.json` files:** every node, edge and cross-layer link is checked when the file loads. A `null` in an optional field (for example a node `uri` or an edge `label`) is treated as if the field were missing. Any other wrong type, such as a numeric `uri`, a node without a `label`, or an entry that is not an object, is refused and the alert banner names the module, the list and the position (for example `nodes[0]` in module `t1`); nothing is partly loaded. Scene IR JSON is stricter and still rejects `null`.

## Reordering Modules

Every Tier 2, Tier 3 and Tier 4 module row in **`Stack & KGs`** has **`↑`** and **`↓`** buttons. They are disabled on the first and last row of a tier. Tier 1 holds a single foundation and is not reordered.

- **Layout follows module order.** In **`Grid`** and **`Force`** layouts the subgraph regions on a plate are placed in the listed order. Earlier releases sorted them by ID, so some existing stacks now look different.
- **Gravity layout** places subgraphs by mass. Module order only breaks ties between equal masses, so a move may leave positions unchanged.
- **Undo / Redo:** each move is one history step (**`Ctrl+Z`** / **`Ctrl+Shift+Z`** or the header buttons).
- **Save / load:** **`Save Stack`** writes the order to the `stack-1.0.0` JSON and loading restores it. Scene-IR and Turtle exports are not guaranteed to keep it.
- **Duplicate IDs:** when two modules declare the same node or graph ID, the earlier module wins, so reordering them changes which definition is shown.
