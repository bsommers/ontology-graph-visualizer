import { describe, expect, it } from "vitest";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { sanitizeExternalUri } from "../../src/ingest/loader";
import {
  classifyEdge,
  getNodeDetail,
  validateSceneDocument,
  type EdgeRelationKind,
  type OntologyTier,
} from "../../src/model/ontologyGraph";

describe("Hospitality 4-tier sample dataset (TC-02)", () => {
  it("produces a valid OntologySceneDocument covering all 4 tiers and 7 subgraphs", () => {
    const doc = buildHospitalitySampleDocument();
    expect(doc.schemaVersion).toBe("1.0.0");
    expect(validateSceneDocument(doc)).toEqual({ ok: true, issues: [] });

    const tiers = new Set<OntologyTier>(doc.nodes.map((n) => n.tier));
    expect(tiers).toEqual(new Set<OntologyTier>([1, 2, 3, 4]));

    const graphIds = new Set(doc.graphs.map((g) => g.id));
    expect(graphIds).toEqual(
      new Set([
        "bfo-core",
        "cco-bridge",
        "hosp-domain",
        "iot-sec-domain",
        "hotel-ops",
        "smart-building-iot",
        "security-network",
      ]),
    );
  });

  it("includes every required node across Tiers 1-4 with constraints and safe URIs", () => {
    const doc = buildHospitalitySampleDocument();
    const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));

    const requiredIds = [
      // Tier 1
      "bfo:Continuant",
      "bfo:MaterialEntity",
      "bfo:GenericallyDependentContinuant",
      "bfo:InformationContentEntity",
      "bfo:Role",
      "bfo:Process",
      "bfo:TemporalRegion",
      // Tier 2
      "cco:Person",
      "cco:Facility",
      "cco:Artifact",
      "cco:NetworkNode",
      "cco:IoTDevice",
      "cco:AuthenticationToken",
      "cco:AuditLog",
      "cco:AccessControlPolicy",
      // Tier 3
      "hosp:Guest",
      "hosp:Room",
      "hosp:Reservation",
      "hosp:CheckInEvent",
      "hosp:CheckOutEvent",
      "hosp:SmartLock",
      "hosp:HVACController",
      "hosp:LightingSystem",
      "hosp:MobileKey",
      "hosp:GuestVLAN",
      "shacl:HospitalityRules",
      // Tier 4
      "guest_jane_doe",
      "res_8841",
      "Room_204",
      "Room_205",
      "Room_206",
      "CheckIn_8841",
      "Door_Lock_204",
      "Thermostat_204",
      "Lighting_204",
      "MobileKey_441",
      "Guest_VLAN_204",
      "POS_VLAN",
      "BackOffice_VLAN",
      "AuditLog_99204",
    ];

    for (const id of requiredIds) {
      const node = nodeMap.get(id);
      expect(node, `Missing node ${id}`).toBeDefined();
      expect(node?.uri).toBeDefined();
      expect(sanitizeExternalUri(node?.uri)).toBe(node?.uri);
      expect(node?.description).toBeTruthy();
    }

    for (const constrainedId of [
      "hosp:Room",
      "hosp:MobileKey",
      "hosp:GuestVLAN",
      "shacl:HospitalityRules",
    ]) {
      const constraints = nodeMap.get(constrainedId)?.constraints ?? [];
      expect(constraints.length, `Expected constraints on ${constrainedId}`).toBeGreaterThan(0);
    }

    expect(nodeMap.get("Room_204")?.properties?.status).toBe("Occupied");
    expect(nodeMap.get("Thermostat_204")?.properties?.mode).toBe("Comfort");
    expect(nodeMap.get("MobileKey_441")?.properties?.isActive).toBe(true);
    expect(nodeMap.get("Guest_VLAN_204")?.properties?.vlanID).toBe(204);
  });

  it("interconnects all 3 Tier-4 subgraphs and builds full cross-tier lineage", () => {
    const doc = buildHospitalitySampleDocument();

    const edgeKinds = new Set<EdgeRelationKind>();
    const tier4InterGraphPairs = new Set<string>();
    const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));

    for (const edge of doc.edges) {
      const kind = classifyEdge(doc, edge);
      expect(kind).not.toBeNull();
      if (kind) {
        edgeKinds.add(kind);
      }
      const src = nodeMap.get(edge.source);
      const dst = nodeMap.get(edge.target);
      if (kind === "inter-graph" && src?.tier === 4 && dst?.tier === 4) {
        const pair = [src.graphId, dst.graphId].sort().join("<->");
        tier4InterGraphPairs.add(pair);
      }
    }

    expect(edgeKinds).toEqual(new Set(["intra-graph", "inter-graph", "cross-tier"]));
    expect(tier4InterGraphPairs).toEqual(
      new Set([
        "hotel-ops<->smart-building-iot",
        "hotel-ops<->security-network",
        "security-network<->smart-building-iot",
      ]),
    );

    const mobileKeyDetail = getNodeDetail(doc, "MobileKey_441");
    expect(mobileKeyDetail).not.toBeNull();
    expect(mobileKeyDetail?.outgoing["intra-graph"].length).toBeGreaterThan(0);
    expect(mobileKeyDetail?.outgoing["inter-graph"].length).toBeGreaterThan(0);
    expect(mobileKeyDetail?.outgoing["cross-tier"].length).toBeGreaterThan(0);
    expect(mobileKeyDetail?.tierLineage[1].length).toBeGreaterThan(0);
    expect(mobileKeyDetail?.tierLineage[2].length).toBeGreaterThan(0);
    expect(mobileKeyDetail?.tierLineage[3].length).toBeGreaterThan(0);
  });

  it("returns fresh deterministic documents on repeated calls", () => {
    const first = buildHospitalitySampleDocument();
    const second = buildHospitalitySampleDocument();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});
