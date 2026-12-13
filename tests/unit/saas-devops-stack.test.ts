import { describe, expect, it } from "vitest";
import {
  ONTOLOGY_STACK_PRESETS,
  TIER1_FOUNDATION_CATALOG,
  TIER2_MIDDLE_CATALOG,
  TIER3_DOMAIN_CATALOG,
} from "../../src/ingest/ontologyCatalog";
import {
  buildSaasDevOpsDocument,
  buildSaasDevOpsStack,
} from "../../src/ingest/saasDevOpsStack";
import {
  dumpStack,
  loadStackFromString,
  saveStackToJson,
} from "../../src/ingest/stackIo";
import { parseTurtleSubset } from "../../src/ingest/turtleLoader";
import { computeSceneLayout } from "../../src/layout/plateTreeLayout";
import {
  collectSceneWarnings,
  getNodeDetail,
  validateSceneDocument,
} from "../../src/model/ontologyGraph";
import { composeStack } from "../../src/model/stackComposer";

describe("SaaS, Cloud, DevSecOps & AI 4-Tier Ontology Stack (BFO 2020)", () => {
  it("composes and validates cleanly with 0 pruned edges and 0 warnings across all 4 tiers", () => {
    const stack = buildSaasDevOpsStack();
    const composed = composeStack(stack);
    expect(composed.prunedEdges).toEqual([]);
    expect(composed.warnings).toEqual([]);

    const doc = buildSaasDevOpsDocument();
    expect(validateSceneDocument(doc)).toEqual({ ok: true, issues: [] });
    expect(collectSceneWarnings(doc)).toEqual([]);

    expect(stack.tier1Foundation.id).toBe("bfo-2020");
    expect(stack.tier2Middle.map((m) => m.id)).toEqual([
      "cco-software-bridge",
      "iao-swo-middle",
      "provo-sdlc-middle",
      "uco-d3fend-middle",
    ]);
    expect(stack.tier3Domains.map((m) => m.id)).toEqual([
      "cloud-infra-domain",
      "cicd-deploy-domain",
      "secscan-appsec-domain",
      "ops-oncall-domain",
      "soc-cirt-domain",
      "saas-dev-vertical",
    ]);
    expect(stack.tier4Graphs.map((m) => m.id)).toEqual([
      "kg-cloud-network",
      "kg-microservices-ai",
      "kg-cicd-secscan",
      "kg-ops-soc-cirt",
    ]);

    expect(doc.graphs.length).toBe(15);
    expect(doc.nodes.length).toBe(127);
    expect(doc.edges.length).toBe(218);
  });

  it("grounds Tier 1 in BFO 2020 PURLs and connects LiteLLM, MCP, Istio, Envoy, CI/CD, and CIRT lineage", () => {
    const doc = buildSaasDevOpsDocument();
    const bfoEntity = doc.nodes.find((n) => n.id === "bfo:BFO_0000001");
    expect(bfoEntity?.uri).toBe("http://purl.obolibrary.org/obo/BFO_0000001");
    expect(bfoEntity?.tier).toBe(1);

    const litellmDetail = getNodeDetail(doc, "inst:litellm_gateway");
    expect(litellmDetail).not.toBeNull();
    expect(litellmDetail?.node.tier).toBe(4);
    expect(
      litellmDetail?.outgoing["cross-tier"].some(
        (e) => e.predicate === "rdf:type" && e.target === "cloud:AIGateway",
      ),
    ).toBe(true);
    expect(litellmDetail?.tierLineage[3].some((n) => n.id === "cloud:AIGateway")).toBe(true);
    expect(litellmDetail?.tierLineage[2].some((n) => n.id === "prov:SoftwareAgent")).toBe(true);

    const eksDetail = getNodeDetail(doc, "inst:eks_prod_cluster");
    expect(eksDetail?.tierLineage[3].some((n) => n.id === "cloud:KubernetesCluster")).toBe(true);
    expect(eksDetail?.tierLineage[1].some((n) => n.id === "bfo:BFO_0000027")).toBe(true);

    const cirtDetail = getNodeDetail(doc, "inst:cirt_case_2026_07");
    expect(cirtDetail).not.toBeNull();
    expect(
      cirtDetail?.incoming["intra-graph"].some(
        (e) =>
          e.predicate === "soc:mitigatesIncident" &&
          e.source === "inst:action_envoy_quarantine",
      ),
    ).toBe(true);
  });

  it("round-trips losslessly through stack-1.0.0 JSON and OGV Turtle and computes finite 3D layout", () => {
    const stack = buildSaasDevOpsStack();
    const jsonPayload = saveStackToJson(stack);
    const reloadedJson = loadStackFromString(jsonPayload);
    expect(reloadedJson.ok).toBe(true);
    if (reloadedJson.ok) {
      expect(composeStack(reloadedJson.value).document).toEqual(
        composeStack(stack).document,
      );
    }

    const ttlPayload = dumpStack(stack, "turtle", { includeOgvMetadata: true });
    expect(ttlPayload).toContain("@prefix bfo: <http://purl.obolibrary.org/obo/> .");
    expect(ttlPayload).toContain("@prefix prov: <http://www.w3.org/ns/prov#> .");
    const parsedTtl = parseTurtleSubset(ttlPayload);
    expect(parsedTtl.ok).toBe(true);
    if (parsedTtl.ok) {
      expect(parsedTtl.value.nodes.length).toBe(127);
      expect(parsedTtl.value.edges.length).toBe(218);
      expect(parsedTtl.value.graphs.length).toBe(15);
    }

    const layoutCrown = computeSceneLayout(buildSaasDevOpsDocument(), {
      orientation: "tier4-crown",
      seed: 42,
    });
    const positionedNodes = Object.values(layoutCrown.nodes);
    expect(positionedNodes.length).toBe(127);
    expect(
      positionedNodes.every(
        (n) =>
          Number.isFinite(n.position.x) &&
          Number.isFinite(n.position.y) &&
          Number.isFinite(n.position.z),
      ),
    ).toBe(true);
  });

  it("exposes BFO 2020, software middle tiers, DevSecOps domains, and full preset in catalogs", () => {
    expect(TIER1_FOUNDATION_CATALOG.some((e) => e.module.id === "bfo-2020")).toBe(true);
    expect(TIER2_MIDDLE_CATALOG.some((e) => e.module.id === "iao-swo-middle")).toBe(true);
    expect(TIER2_MIDDLE_CATALOG.some((e) => e.module.id === "uco-d3fend-middle")).toBe(true);
    expect(TIER3_DOMAIN_CATALOG.some((e) => e.module.id === "cloud-infra-domain")).toBe(true);
    expect(TIER3_DOMAIN_CATALOG.some((e) => e.module.id === "soc-cirt-domain")).toBe(true);

    const preset = ONTOLOGY_STACK_PRESETS.find(
      (p) => p.id === "saas-cloud-devsecops-4tier",
    );
    expect(preset).toBeDefined();
    expect(preset?.buildStack().tier1Foundation.id).toBe("bfo-2020");
  });
});
