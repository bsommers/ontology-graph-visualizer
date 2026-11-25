import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT_CONFIG,
  computePlateElevations,
  computeSceneLayout,
  interpolatePlateElevations,
  type SubgraphRegionGeometry,
} from "../../src/layout/plateTreeLayout";
import type {
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  SubgraphDescriptor,
} from "../../src/model/ontologyGraph";

const TIERS: readonly OntologyTier[] = [1, 2, 3, 4];

function buildMultiSubgraphDoc(): OntologySceneDocument {
  const graphs: SubgraphDescriptor[] = [
    { id: "bfo-core", label: "BFO Core", tier: 1 },
    { id: "cco-bridge", label: "CCO Bridge", tier: 2 },
    { id: "hosp-domain", label: "Hospitality Domain", tier: 3 },
    { id: "iot-sec-domain", label: "IoT Security Domain", tier: 3 },
    { id: "hotel-ops", label: "Hotel Ops", tier: 4 },
    { id: "smart-building-iot", label: "Smart Building IoT", tier: 4 },
    { id: "security-network", label: "Security Network", tier: 4 },
  ];

  const nodes: OntologyNode[] = [
    { id: "bfo:MaterialEntity", label: "MaterialEntity", tier: 1, graphId: "bfo-core", kind: "class" },
    { id: "bfo:Process", label: "Process", tier: 1, graphId: "bfo-core", kind: "class" },
    { id: "cco:Person", label: "Person", tier: 2, graphId: "cco-bridge", kind: "class" },
    { id: "cco:IoTDevice", label: "IoTDevice", tier: 2, graphId: "cco-bridge", kind: "class" },
    { id: "hosp:Guest", label: "Guest", tier: 3, graphId: "hosp-domain", kind: "class" },
    { id: "hosp:Room", label: "Room", tier: 3, graphId: "hosp-domain", kind: "class" },
    { id: "hosp:SmartLock", label: "SmartLock", tier: 3, graphId: "iot-sec-domain", kind: "class" },
    { id: "hosp:MobileKey", label: "MobileKey", tier: 3, graphId: "iot-sec-domain", kind: "class" },
    { id: "guest_jane", label: "Jane Doe", tier: 4, graphId: "hotel-ops", kind: "instance" },
    { id: "Room_204", label: "Room 204", tier: 4, graphId: "hotel-ops", kind: "instance" },
    { id: "Door_Lock_204", label: "Door Lock 204", tier: 4, graphId: "smart-building-iot", kind: "instance" },
    { id: "MobileKey_441", label: "MobileKey 441", tier: 4, graphId: "smart-building-iot", kind: "instance" },
    { id: "Guest_VLAN_204", label: "Guest VLAN 204", tier: 4, graphId: "security-network", kind: "instance" },
  ];

  const edges: OntologyEdge[] = [
    { id: "e-cross-1", source: "cco:Person", target: "bfo:MaterialEntity", predicate: "rdfs:subClassOf" },
    { id: "e-cross-2", source: "hosp:Guest", target: "cco:Person", predicate: "rdfs:subClassOf" },
    { id: "e-cross-3", source: "guest_jane", target: "hosp:Guest", predicate: "rdf:type" },
    { id: "e-cross-4", source: "Door_Lock_204", target: "hosp:SmartLock", predicate: "rdf:type" },
    { id: "e-intra-1", source: "Room_204", target: "guest_jane", predicate: "hosp:occupiedBy" },
    { id: "e-inter-1", source: "Door_Lock_204", target: "Room_204", predicate: "hosp:installedOnRoom" },
    { id: "e-inter-2", source: "guest_jane", target: "Guest_VLAN_204", predicate: "hosp:assignedToVLAN" },
  ];

  return {
    schemaVersion: "1.0.0",
    id: "multi-subgraph-test",
    title: "Multi-Subgraph Test",
    graphs,
    nodes,
    edges,
  };
}

function aabbOverlapsXZ(a: SubgraphRegionGeometry, b: SubgraphRegionGeometry): boolean {
  const aMinX = a.center.x - a.width / 2;
  const aMaxX = a.center.x + a.width / 2;
  const aMinZ = a.center.z - a.depth / 2;
  const aMaxZ = a.center.z + a.depth / 2;

  const bMinX = b.center.x - b.width / 2;
  const bMaxX = b.center.x + b.width / 2;
  const bMinZ = b.center.z - b.depth / 2;
  const bMaxZ = b.center.z + b.depth / 2;

  return aMinX < bMaxX && aMaxX > bMinX && aMinZ < bMaxZ && aMaxZ > bMinZ;
}

describe("plateTreeLayout", () => {
  describe("TC-03: plate elevations and flip interpolation", () => {
    it("computes strictly monotonic inverted elevations for tier4-roots and tier4-crown", () => {
      const roots = computePlateElevations("tier4-roots", 120);
      expect(roots).toEqual({ 1: 180, 2: 60, 3: -60, 4: -180 });
      expect(roots[1]).toBeGreaterThan(roots[2]);
      expect(roots[2]).toBeGreaterThan(roots[3]);
      expect(roots[3]).toBeGreaterThan(roots[4]);

      const crown = computePlateElevations("tier4-crown", 120);
      expect(crown).toEqual({ 4: 180, 3: 60, 2: -60, 1: -180 });
      expect(crown[4]).toBeGreaterThan(crown[3]);
      expect(crown[3]).toBeGreaterThan(crown[2]);
      expect(crown[2]).toBeGreaterThan(crown[1]);
    });

    it("normalizes -0 to +0 when spacing is 0", () => {
      const zeroRoots = computePlateElevations("tier4-roots", 0);
      for (const tier of TIERS) {
        expect(Object.is(zeroRoots[tier], 0)).toBe(true);
      }
    });

    it("interpolates flip elevations with exact endpoints, midpoint y=0, and NaN safety", () => {
      const start = interpolatePlateElevations("tier4-roots", "tier4-crown", 0, 120);
      expect(start).toEqual(computePlateElevations("tier4-roots", 120));

      const beforeStart = interpolatePlateElevations("tier4-roots", "tier4-crown", -0.5, 120);
      expect(beforeStart).toEqual(start);

      const mid = interpolatePlateElevations("tier4-roots", "tier4-crown", 0.5, 120);
      for (const tier of TIERS) {
        expect(Object.is(mid[tier], 0)).toBe(true);
      }

      const end = interpolatePlateElevations("tier4-roots", "tier4-crown", 1, 120);
      expect(end).toEqual(computePlateElevations("tier4-crown", 120));

      const afterEnd = interpolatePlateElevations("tier4-roots", "tier4-crown", 1.5, 120);
      expect(afterEnd).toEqual(end);

      const nanT = interpolatePlateElevations("tier4-roots", "tier4-crown", Number.NaN, 120);
      expect(nanT).toEqual(start);
    });
  });

  describe("TC-04: multi-subgraph layout bounds and non-overlapping XZ packing", () => {
    it("places every node within its subgraph pad and tier plate with zero subgraph AABB overlap", () => {
      const doc = buildMultiSubgraphDoc();
      const layout = computeSceneLayout(doc, DEFAULT_LAYOUT_CONFIG);

      expect(layout.orientation).toBe("tier4-roots");
      expect(Object.keys(layout.nodes)).toHaveLength(doc.nodes.length);
      expect(layout.edges).toHaveLength(doc.edges.length);

      const subgraphById = new Map(layout.subgraphs.map((sg) => [sg.graphId, sg]));

      for (const tier of TIERS) {
        const plate = layout.plates[tier];
        const tierSubgraphs = layout.subgraphs.filter((sg) => sg.tier === tier);
        for (let i = 0; i < tierSubgraphs.length; i += 1) {
          const a = tierSubgraphs[i];
          expect(a.center.y).toBe(plate.y);
          expect(Math.abs(a.center.x) + a.width / 2).toBeLessThanOrEqual(
            plate.width / 2 - DEFAULT_LAYOUT_CONFIG.platePadding + 1e-6,
          );
          expect(Math.abs(a.center.z) + a.depth / 2).toBeLessThanOrEqual(
            plate.depth / 2 - DEFAULT_LAYOUT_CONFIG.platePadding + 1e-6,
          );
          for (let j = i + 1; j < tierSubgraphs.length; j += 1) {
            expect(aabbOverlapsXZ(a, tierSubgraphs[j])).toBe(false);
          }
        }
      }

      for (const node of doc.nodes) {
        const positioned = layout.nodes[node.id];
        const sg = subgraphById.get(node.graphId);
        const plate = layout.plates[node.tier];
        expect(positioned).toBeDefined();
        expect(sg).toBeDefined();
        expect(positioned.position.y).toBe(plate.y);
        expect(positioned.position.x).toBeGreaterThanOrEqual(sg!.center.x - sg!.width / 2);
        expect(positioned.position.x).toBeLessThanOrEqual(sg!.center.x + sg!.width / 2);
        expect(positioned.position.z).toBeGreaterThanOrEqual(sg!.center.z - sg!.depth / 2);
        expect(positioned.position.z).toBeLessThanOrEqual(sg!.center.z + sg!.depth / 2);
        expect(Math.abs(positioned.position.x)).toBeLessThanOrEqual(
          plate.width / 2 - DEFAULT_LAYOUT_CONFIG.platePadding + 1e-6,
        );
        expect(Math.abs(positioned.position.z)).toBeLessThanOrEqual(
          plate.depth / 2 - DEFAULT_LAYOUT_CONFIG.platePadding + 1e-6,
        );
      }

      for (const edge of layout.edges) {
        expect(edge.controlPoints).toHaveLength(4);
        const [p0, p1, p2, p3] = edge.controlPoints;
        if (edge.relationKind === "cross-tier") {
          const dy = p3.y - p0.y;
          expect(p1.y).toBeCloseTo(p0.y + dy * 0.45, 6);
          expect(p2.y).toBeCloseTo(p3.y - dy * 0.45, 6);
        } else {
          expect(p1.y).toBeGreaterThan(p0.y);
          expect(p2.y).toBeGreaterThan(p3.y);
        }
      }
    });
  });

  describe("TC-07: boundary cases (0 nodes, 1 node, empty tier, self-loop, Unicode)", () => {
    it("emits valid minimal plates for an empty document", () => {
      const emptyDoc: OntologySceneDocument = {
        schemaVersion: "1.0.0",
        id: "empty-doc",
        title: "Empty",
        graphs: [],
        nodes: [],
        edges: [],
      };
      const layout = computeSceneLayout(emptyDoc);
      for (const tier of TIERS) {
        const plate = layout.plates[tier];
        expect(plate.nodeCount).toBe(0);
        expect(plate.width).toBeGreaterThanOrEqual(2 * DEFAULT_LAYOUT_CONFIG.platePadding);
        expect(plate.depth).toBeGreaterThanOrEqual(2 * DEFAULT_LAYOUT_CONFIG.platePadding);
      }
      expect(Number.isFinite(layout.bounds.min.x)).toBe(true);
      expect(Number.isFinite(layout.bounds.max.z)).toBe(true);
    });

    it("handles 1 node, empty Tier-3 plate, self-loop edge, and Unicode labels without NaN", () => {
      const boundaryDoc: OntologySceneDocument = {
        schemaVersion: "1.0.0",
        id: "boundary-doc",
        title: "Boundary 境界",
        graphs: [
          { id: "bfo-only", label: "BFO Ω", tier: 1 },
          { id: "tier3-empty", label: "Empty Domain", tier: 3 },
        ],
        nodes: [
          {
            id: "node:Ω",
            label: "温度センサー 21.0°C",
            tier: 1,
            graphId: "bfo-only",
            kind: "class",
          },
        ],
        edges: [
          {
            id: "self-loop",
            source: "node:Ω",
            target: "node:Ω",
            predicate: "owl:sameAs",
          },
        ],
      };

      const layout = computeSceneLayout(boundaryDoc);
      expect(layout.plates[1].nodeCount).toBe(1);
      expect(layout.plates[3].nodeCount).toBe(0);
      expect(layout.plates[3].width).toBeGreaterThanOrEqual(2 * DEFAULT_LAYOUT_CONFIG.platePadding);
      expect(layout.plates[3].depth).toBeGreaterThanOrEqual(2 * DEFAULT_LAYOUT_CONFIG.platePadding);

      const loop = layout.edges[0];
      expect(loop.relationKind).toBe("intra-graph");
      for (const pt of loop.controlPoints) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(Number.isFinite(pt.z)).toBe(true);
      }
      expect(loop.controlPoints[1].y).toBeGreaterThan(loop.controlPoints[0].y);
    });
  });

  describe("TC-11: idempotency across flip round-trip and repeated layout calls", () => {
    it("produces bit-identical coordinates across repeated runs and roots -> crown -> roots flip", () => {
      const doc = buildMultiSubgraphDoc();
      const first = computeSceneLayout(doc, { ...DEFAULT_LAYOUT_CONFIG, orientation: "tier4-roots", seed: 77 });
      const second = computeSceneLayout(doc, { ...DEFAULT_LAYOUT_CONFIG, orientation: "tier4-roots", seed: 77 });
      const flipped = computeSceneLayout(doc, { ...DEFAULT_LAYOUT_CONFIG, orientation: "tier4-crown", seed: 77 });
      const restored = computeSceneLayout(doc, { ...DEFAULT_LAYOUT_CONFIG, orientation: "tier4-roots", seed: 77 });

      expect(second).toEqual(first);
      expect(restored).toEqual(first);

      for (const nodeId of Object.keys(first.nodes)) {
        expect(flipped.nodes[nodeId].position.x).toBe(first.nodes[nodeId].position.x);
        expect(flipped.nodes[nodeId].position.z).toBe(first.nodes[nodeId].position.z);
        expect(flipped.nodes[nodeId].position.y).toBe(-first.nodes[nodeId].position.y);
      }
    });
  });
});
