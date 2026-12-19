import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT_CONFIG,
  computePlaneThicknessBounds,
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

  describe("cloud shapes, cluster modes, and thickness bounds", () => {
    function buildDenseHubClusterDoc(): OntologySceneDocument {
      const graphs: SubgraphDescriptor[] = [
        { id: "t1-core", label: "T1 Core", tier: 1 },
        { id: "t2-mid", label: "T2 Mid", tier: 2 },
        { id: "t3-dom", label: "T3 Dom", tier: 3 },
        { id: "t4-heavy", label: "T4 Heavy", tier: 4 },
        { id: "t4-light-a", label: "T4 Light A", tier: 4 },
        { id: "t4-light-b", label: "T4 Light B", tier: 4 },
        { id: "t4-light-c", label: "T4 Light C", tier: 4 },
      ];

      const nodes: OntologyNode[] = [
        { id: "t1-root", label: "T1 Root", tier: 1, graphId: "t1-core", kind: "class" },
        { id: "t2-hub", label: "T2 Hub", tier: 2, graphId: "t2-mid", kind: "class" },
        { id: "t3-hub", label: "T3 Hub", tier: 3, graphId: "t3-dom", kind: "class" },
        { id: "t4-hub", label: "T4 Hub", tier: 4, graphId: "t4-heavy", kind: "instance" },
      ];

      const edges: OntologyEdge[] = [
        { id: "x-1", source: "t2-hub", target: "t1-root", predicate: "rdfs:subClassOf" },
        { id: "x-2", source: "t3-hub", target: "t2-hub", predicate: "rdfs:subClassOf" },
        { id: "x-3", source: "t4-hub", target: "t3-hub", predicate: "rdf:type" },
      ];

      for (let i = 0; i < 15; i += 1) {
        const id = `heavy-leaf-${i}`;
        nodes.push({ id, label: id, tier: 4, graphId: "t4-heavy", kind: "instance" });
        edges.push({ id: `e-h-${i}`, source: id, target: "t4-hub", predicate: "rel:attachedTo" });
      }

      const lightGraphs = ["t4-light-a", "t4-light-b", "t4-light-c"];
      for (const gId of lightGraphs) {
        for (let i = 0; i < 12; i += 1) {
          const id = `${gId}-n-${i}`;
          nodes.push({ id, label: id, tier: 4, graphId: gId, kind: "instance" });
          if (i > 0) {
            edges.push({
              id: `e-${gId}-${i}`,
              source: id,
              target: `${gId}-n-0`,
              predicate: "rel:linkedTo",
            });
          }
        }
      }

      return {
        schemaVersion: "1.0.0",
        id: "dense-hub-doc",
        title: "Dense Hub Cluster",
        graphs,
        nodes,
        edges,
      };
    }

    it("computes auto-bounded planeThicknessBounds across default and custom plateSpacingY", () => {
      const doc = buildDenseHubClusterDoc();
      const defaultBounds = computePlaneThicknessBounds(doc);
      expect(defaultBounds.min).toBe(0);
      expect(defaultBounds.step).toBe(1);
      expect(defaultBounds.max).toBeLessThanOrEqual(
        Math.floor(DEFAULT_LAYOUT_CONFIG.plateSpacingY * 0.65),
      );
      expect(defaultBounds.defaultThickness).toBeGreaterThan(0);
      expect(defaultBounds.defaultThickness).toBeLessThanOrEqual(defaultBounds.max);
      expect(defaultBounds.defaultThickness).toBe(Math.round(defaultBounds.max * 0.55));

      const tightBounds = computePlaneThicknessBounds(doc, 24);
      expect(tightBounds.min).toBe(0);
      expect(tightBounds.max).toBeLessThanOrEqual(Math.floor(24 * 0.65));
      expect(tightBounds.defaultThickness).toBeGreaterThan(0);
      expect(tightBounds.defaultThickness).toBeLessThanOrEqual(tightBounds.max);

      const wideBounds = computePlaneThicknessBounds(doc, 240);
      expect(wideBounds.max).toBeGreaterThanOrEqual(defaultBounds.max);
      expect(wideBounds.max).toBeLessThanOrEqual(Math.floor(240 * 0.65));
    });

    it("clamps negative and excessive planeThickness to [0, thicknessBounds.max]", () => {
      const doc = buildMultiSubgraphDoc();
      const negLayout = computeSceneLayout(doc, { planeThickness: -25 });
      expect(negLayout.planeThickness).toBe(0);
      for (const node of Object.values(negLayout.nodes)) {
        expect(node.position.y).toBe(negLayout.plates[node.tier].y);
      }

      const maxLayout = computeSceneLayout(doc, { planeThickness: 9999 });
      expect(maxLayout.planeThickness).toBe(maxLayout.thicknessBounds.max);
      for (const node of Object.values(maxLayout.nodes)) {
        const dy = Math.abs(node.position.y - maxLayout.plates[node.tier].y);
        expect(dy).toBeLessThanOrEqual(maxLayout.planeThickness / 2 + 1e-6);
      }
      expect(maxLayout.bounds.min.y).toBeLessThanOrEqual(
        maxLayout.plates[4].y - maxLayout.planeThickness / 2 + 1e-6,
      );
      expect(maxLayout.bounds.max.y).toBeGreaterThanOrEqual(
        maxLayout.plates[1].y + maxLayout.planeThickness / 2 - 1e-6,
      );
    });

    it("enforces elliptical plate containment and lens-tapered thickness in lenticular mode", () => {
      const doc = buildDenseHubClusterDoc();
      const layout = computeSceneLayout(doc, {
        planeShape: "lenticular",
        layoutMode: "grid",
        planeThickness: 40,
        seed: 19,
      });

      expect(layout.planeShape).toBe("lenticular");
      expect(layout.planeThickness).toBe(40);

      const plate4 = layout.plates[4];
      const rx4 = plate4.width / 2;
      const rz4 = plate4.depth / 2;
      const centerOffsets: number[] = [];
      const rimOffsets: number[] = [];

      for (const node of Object.values(layout.nodes)) {
        const plate = layout.plates[node.tier];
        const rx = plate.width / 2;
        const rz = plate.depth / 2;
        const ellipseVal = (node.position.x / rx) ** 2 + (node.position.z / rz) ** 2;
        expect(ellipseVal).toBeLessThanOrEqual(1 + 1e-6);

        const r = Math.min(1, Math.hypot(node.position.x / rx, node.position.z / rz));
        const localHalf = (layout.planeThickness / 2) * Math.sqrt(Math.max(0, 1 - r * r));
        const absDy = Math.abs(node.position.y - plate.y);
        expect(absDy).toBeLessThanOrEqual(localHalf + 1e-6);

        if (node.tier === 4) {
          const r4 = Math.hypot(node.position.x / rx4, node.position.z / rz4);
          if (r4 < 0.35) {
            centerOffsets.push(absDy);
          } else if (r4 > 0.65) {
            rimOffsets.push(absDy);
          }
        }
      }

      expect(centerOffsets.length).toBeGreaterThan(0);
      expect(rimOffsets.length).toBeGreaterThan(0);
      const meanCenter = centerOffsets.reduce((a, b) => a + b, 0) / centerOffsets.length;
      const meanRim = rimOffsets.reduce((a, b) => a + b, 0) / rimOffsets.length;
      expect(meanRim).toBeLessThan(meanCenter);
    });

    it("lays out force and gravity modes deterministically within plate bounds and centers hubs", () => {
      const doc = buildDenseHubClusterDoc();

      const forceA = computeSceneLayout(doc, { layoutMode: "force", seed: 101 });
      const forceB = computeSceneLayout(doc, { layoutMode: "force", seed: 101 });
      expect(forceA).toEqual(forceB);

      const gravityA = computeSceneLayout(doc, { layoutMode: "gravity", seed: 101 });
      const gravityB = computeSceneLayout(doc, { layoutMode: "gravity", seed: 101 });
      expect(gravityA).toEqual(gravityB);

      for (const layout of [forceA, gravityA]) {
        for (const node of Object.values(layout.nodes)) {
          expect(Number.isFinite(node.position.x)).toBe(true);
          expect(Number.isFinite(node.position.y)).toBe(true);
          expect(Number.isFinite(node.position.z)).toBe(true);
          const plate = layout.plates[node.tier];
          expect(Math.abs(node.position.x)).toBeLessThanOrEqual(plate.width / 2 + 1e-6);
          expect(Math.abs(node.position.z)).toBeLessThanOrEqual(plate.depth / 2 + 1e-6);
        }
      }

      const heavySg = gravityA.subgraphs.find((sg) => sg.graphId === "t4-heavy");
      expect(heavySg).toBeDefined();
      const hubPos = gravityA.nodes["t4-hub"].position;
      const hubDistToCluster = Math.hypot(
        hubPos.x - heavySg!.center.x,
        hubPos.z - heavySg!.center.z,
      );
      const hubDistToPlateCenter = Math.hypot(hubPos.x, hubPos.z);

      let maxLeafDistToCluster = 0;
      let maxLeafDistToPlateCenter = 0;
      for (let i = 0; i < 15; i += 1) {
        const leafPos = gravityA.nodes[`heavy-leaf-${i}`].position;
        const dCluster = Math.hypot(
          leafPos.x - heavySg!.center.x,
          leafPos.z - heavySg!.center.z,
        );
        const dPlate = Math.hypot(leafPos.x, leafPos.z);
        if (dCluster > maxLeafDistToCluster) maxLeafDistToCluster = dCluster;
        if (dPlate > maxLeafDistToPlateCenter) maxLeafDistToPlateCenter = dPlate;
      }
      expect(hubDistToCluster).toBeLessThan(maxLeafDistToCluster);
      expect(hubDistToPlateCenter).toBeLessThan(maxLeafDistToPlateCenter);
    });

    it("applies manualOffsets exclusively along XZ while preserving Y, updating routed edges and bounds", () => {
      const doc = buildMultiSubgraphDoc();
      const base = computeSceneLayout(doc, {
        orientation: "tier4-roots",
        planeShape: "lenticular",
        planeThickness: 24,
        seed: 77,
      });

      const emptyOffsets = computeSceneLayout(doc, {
        orientation: "tier4-roots",
        planeShape: "lenticular",
        planeThickness: 24,
        seed: 77,
        manualOffsets: {},
      });
      expect(emptyOffsets).toEqual(base);

      const movedId = doc.nodes[0].id;
      const baseNode = base.nodes[movedId];
      const moved = computeSceneLayout(doc, {
        orientation: "tier4-roots",
        planeShape: "lenticular",
        planeThickness: 24,
        seed: 77,
        manualOffsets: {
          [movedId]: { dx: 180, dz: -95 },
          "non-existent-node": { dx: 500, dz: 500 },
        },
      });

      expect(moved.nodes[movedId].position.x).toBeCloseTo(baseNode.position.x + 180, 6);
      expect(moved.nodes[movedId].position.y).toBe(baseNode.position.y);
      expect(moved.nodes[movedId].position.z).toBeCloseTo(baseNode.position.z - 95, 6);

      // Incident edges reflect updated controlPoints[0]/[3]
      for (const edge of moved.edges) {
        if (edge.source === movedId) {
          expect(edge.controlPoints[0]).toEqual(moved.nodes[movedId].position);
        }
        if (edge.target === movedId) {
          expect(edge.controlPoints[3]).toEqual(moved.nodes[movedId].position);
        }
      }

      // Bounds expand to enclose moved node
      expect(moved.bounds.max.x).toBeGreaterThanOrEqual(
        moved.nodes[movedId].position.x + moved.nodes[movedId].radius - 1e-6,
      );
      expect(moved.bounds.min.z).toBeLessThanOrEqual(
        moved.nodes[movedId].position.z - moved.nodes[movedId].radius + 1e-6,
      );

      // NaN / Infinity offsets sanitize to 0
      const nanSanitized = computeSceneLayout(doc, {
        orientation: "tier4-roots",
        planeShape: "lenticular",
        planeThickness: 24,
        seed: 77,
        manualOffsets: { [movedId]: { dx: Number.NaN, dz: Number.POSITIVE_INFINITY } },
      });
      expect(nanSanitized).toEqual(base);

      // Crown <-> Roots flip preserves XZ offsets and keeps plate-local thickness offset Y invariant
      const crownMoved = computeSceneLayout(doc, {
        orientation: "tier4-crown",
        planeShape: "lenticular",
        planeThickness: 24,
        seed: 77,
        manualOffsets: { [movedId]: { dx: 180, dz: -95 } },
      });
      expect(crownMoved.nodes[movedId].position.x).toBe(moved.nodes[movedId].position.x);
      expect(crownMoved.nodes[movedId].position.z).toBe(moved.nodes[movedId].position.z);
      expect(crownMoved.plates[baseNode.tier].y).toBe(-moved.plates[baseNode.tier].y);
      expect(
        crownMoved.nodes[movedId].position.y - crownMoved.plates[baseNode.tier].y,
      ).toBeCloseTo(
        moved.nodes[movedId].position.y - moved.plates[baseNode.tier].y,
        6,
      );
    });
  });
});

describe("DATA-02 declared subgraph order", () => {
  const graph = (id: string): SubgraphDescriptor => ({ id, label: id, tier: 4 });
  const nodesFor = (graphId: string, count: number): OntologyNode[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${graphId}-n${i}`,
      label: `${graphId} ${i}`,
      tier: 4 as const,
      graphId,
      kind: "instance" as const,
    }));
  const buildDoc = (
    declared: readonly string[],
    sizes: Readonly<Record<string, number>>,
  ): OntologySceneDocument => ({
    schemaVersion: "1.0.0",
    id: "order-test",
    title: "Order Test",
    graphs: declared.map(graph),
    nodes: Object.entries(sizes).flatMap(([id, count]) => nodesFor(id, count)),
    edges: [],
  });
  const centres = (
    doc: OntologySceneDocument,
    layoutMode: "grid" | "force" | "gravity",
  ) =>
    Object.fromEntries(
      computeSceneLayout(doc, { layoutMode }).subgraphs.map((sg) => [sg.graphId, sg.center]),
    );
  const equal = { alpha: 4, beta: 4 };

  it("swaps grid region centres with the declared order", () => {
    const forward = centres(buildDoc(["alpha", "beta"], equal), "grid");
    const reversed = centres(buildDoc(["beta", "alpha"], equal), "grid");
    expect(reversed.alpha).toEqual(forward.beta);
    expect(reversed.beta).toEqual(forward.alpha);
  });

  it("follows declared order in force mode, deterministically", () => {
    const forward = centres(buildDoc(["alpha", "beta"], equal), "force");
    const reversed = centres(buildDoc(["beta", "alpha"], equal), "force");
    expect(reversed).not.toEqual(forward);
    expect(centres(buildDoc(["alpha", "beta"], equal), "force")).toEqual(forward);
  });

  it("breaks equal-mass gravity ties by declared order", () => {
    const forward = centres(buildDoc(["alpha", "beta"], equal), "gravity");
    const reversed = centres(buildDoc(["beta", "alpha"], equal), "gravity");
    expect(JSON.stringify(reversed.alpha)).not.toBe(JSON.stringify(forward.alpha));
  });

  it("keeps a heavier gravity subgraph anchored in either order", () => {
    const sizes = { alpha: 2, beta: 9 };
    const forward = centres(buildDoc(["alpha", "beta"], sizes), "gravity");
    const reversed = centres(buildDoc(["beta", "alpha"], sizes), "gravity");
    expect(reversed.beta).toEqual(forward.beta);
  });

  it("places undeclared graph ids after declared ones, alphabetically", () => {
    const doc = buildDoc(["zulu", "mike"], { yankee: 1, mike: 1, bravo: 1, zulu: 1 });
    expect(computeSceneLayout(doc).plates[4].graphIds).toEqual([
      "zulu",
      "mike",
      "bravo",
      "yankee",
    ]);
  });
});
