import { describe, expect, it } from "vitest";
import {
  applyTransaction,
  buildDefaultOntologyStack,
  composeStack,
  createEdge,
  createNode,
  createSubgraph,
  deleteEdge,
  deleteNode,
  deleteSubgraph,
  previewDeleteNodeImpact,
  previewDeleteSubgraphImpact,
  removeEdgeMetadata,
  removeNodeProperty,
  setEdgeMetadata,
  setNodeConstraints,
  setNodeProperty,
  updateEdge,
  updateModuleMeta,
  updateNode,
  updateStackMeta,
  updateSubgraph,
} from "../../src/index";

describe("editorCommands: transactional 4-tier CRUD & guardrails", () => {
  it("supports creating, updating, migrating, and deleting nodes across Tiers 1-4", () => {
    const stack = buildDefaultOntologyStack();

    // Upper-tier guardrail blocks Tier 1/2 edits when locked
    const lockedCreate = createNode(
      stack,
      { tier: 2, graphId: "cco-bridge", label: "Locked CCO Class" },
      { allowUpperTierMutations: false },
    );
    expect(lockedCreate.ok).toBe(false);
    if (!lockedCreate.ok) {
      expect(lockedCreate.issues[0]?.code).toBe("UPPER_TIER_LOCKED");
    }

    const lockedUpdate = updateNode(
      stack,
      "bfo:MaterialEntity",
      { label: "Renamed BFO" },
      { allowUpperTierMutations: false },
    );
    expect(lockedUpdate.ok).toBe(false);
    if (!lockedUpdate.ok) {
      expect(lockedUpdate.issues[0]?.code).toBe("UPPER_TIER_LOCKED");
    }

    // Create Tier 3 domain class when upper tiers locked (T3-T4 allowed)
    const t3Created = createNode(
      stack,
      {
        tier: 3,
        graphId: "hosp-domain",
        label: "ConciergeService",
        kind: "class",
        constraints: ["sh:minCount 1"],
        typeTargetId: "cco:Facility",
      },
      { allowUpperTierMutations: false },
    );
    expect(t3Created.ok).toBe(true);
    if (!t3Created.ok) return;
    const t3NodeId = t3Created.affectedNodeIds[0];
    expect(
      t3Created.document.nodes.some(
        (n) => n.id === t3NodeId && n.tier === 3 && n.constraints?.[0] === "sh:minCount 1",
      ),
    ).toBe(true);
    expect(
      t3Created.document.edges.some(
        (e) => e.source === t3NodeId && e.target === "cco:Facility" && e.predicate === "rdf:type",
      ),
    ).toBe(true);

    // Create Tier 2 class when unlocked
    const t2Created = createNode(
      t3Created.stack,
      { tier: 2, graphId: "cco-bridge", label: "HospitalityActor", kind: "class" },
      { allowUpperTierMutations: true },
    );
    expect(t2Created.ok).toBe(true);
    if (!t2Created.ok) return;

    // Migrate node from hotel-ops to smart-building-iot and verify incident edge reclassification
    const moved = updateNode(t2Created.stack, "Room_204", {
      graphId: "smart-building-iot",
      label: "Room 204 Migrated",
      sourceRef: "spec/room-204.ttl#L10",
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const migratedNode = moved.document.nodes.find((n) => n.id === "Room_204");
    expect(migratedNode?.graphId).toBe("smart-building-iot");
    expect(migratedNode?.label).toBe("Room 204 Migrated");
    expect(migratedNode?.sourceRef).toBe("spec/room-204.ttl#L10");

    // Preview delete impact & enforce reject-if-referenced vs cascade
    const impact = previewDeleteNodeImpact(moved.stack, "Room_204");
    expect(impact).not.toBeNull();
    expect(impact!.incidentEdges.length).toBeGreaterThan(0);

    const rejectedDelete = deleteNode(moved.stack, "Room_204", "reject-if-referenced");
    expect(rejectedDelete.ok).toBe(false);
    if (!rejectedDelete.ok) {
      expect(rejectedDelete.issues[0]?.code).toBe("REFERENCED_ENTITY");
    }

    const cascadedDelete = deleteNode(moved.stack, "Room_204", "cascade");
    expect(cascadedDelete.ok).toBe(true);
    if (!cascadedDelete.ok) return;
    expect(cascadedDelete.removedEdges.length).toBe(impact!.incidentEdges.length);
    expect(cascadedDelete.document.nodes.some((n) => n.id === "Room_204")).toBe(false);
    expect(
      cascadedDelete.document.edges.some(
        (e) => e.source === "Room_204" || e.target === "Room_204",
      ),
    ).toBe(false);
  });

  it("supports edge CRUD (directed/undirected, metadata, module placement) and property/constraint helpers", () => {
    const stack = buildDefaultOntologyStack();

    // Intra-module edge goes into owning module edges; cross-module goes to crossLayerLinks
    const intra = createEdge(stack, {
      source: "Room_204",
      target: "Room_205",
      predicate: "hosp:adjacentTo",
      directed: false,
      metadata: { weight: 1, symmetric: true },
    });
    expect(intra.ok).toBe(true);
    if (!intra.ok) return;
    const intraEdgeId = intra.affectedEdgeIds[0];
    const hotelMod = intra.stack.tier4Graphs.find((m) => m.id === "hotel-ops")!;
    expect(hotelMod.edges.some((e) => e.id === intraEdgeId && e.directed === false)).toBe(true);

    // Update edge metadata and re-target across subgraphs -> moves to crossLayerLinks
    const withMeta = setEdgeMetadata(intra.stack, intraEdgeId, "verified", true);
    expect(withMeta.ok).toBe(true);
    if (!withMeta.ok) return;
    const withoutMeta = removeEdgeMetadata(withMeta.stack, intraEdgeId, "weight");
    expect(withoutMeta.ok).toBe(true);
    if (!withoutMeta.ok) return;

    const retargeted = updateEdge(withoutMeta.stack, intraEdgeId, {
      target: "Door_Lock_204",
      predicate: "hosp:hasSmartLock",
    });
    expect(retargeted.ok).toBe(true);
    if (!retargeted.ok) return;
    expect(
      retargeted.stack.crossLayerLinks.some(
        (e) => e.id === intraEdgeId && e.metadata?.verified === true && e.metadata?.weight === undefined,
      ),
    ).toBe(true);

    const deletedEdge = deleteEdge(retargeted.stack, intraEdgeId);
    expect(deletedEdge.ok).toBe(true);
    if (!deletedEdge.ok) return;
    expect(deletedEdge.removedEdges).toHaveLength(1);

    const missingEdge = deleteEdge(deletedEdge.stack, "does-not-exist");
    expect(missingEdge.ok).toBe(false);
    if (!missingEdge.ok) {
      expect(missingEdge.issues[0]?.code).toBe("EDGE_NOT_FOUND");
    }

    // Properties & constraints helpers
    const propSet = setNodeProperty(deletedEdge.stack, "Room_204", "wing", "North");
    expect(propSet.ok).toBe(true);
    if (!propSet.ok) return;
    const propRemoved = removeNodeProperty(propSet.stack, "Room_204", "wing");
    expect(propRemoved.ok).toBe(true);
    if (!propRemoved.ok) return;
    const withConstraints = setNodeConstraints(propRemoved.stack, "Room_204", [
      "Must remain positive occupancy",
    ]);
    expect(withConstraints.ok).toBe(true);
    if (!withConstraints.ok) return;
    expect(
      withConstraints.document.nodes.find((n) => n.id === "Room_204")?.constraints,
    ).toEqual(["Must remain positive occupancy"]);
  });

  it("supports stack/module/subgraph CRUD and atomic rollback on failed transactions", () => {
    const stack = buildDefaultOntologyStack();

    const metaRes = updateStackMeta(stack, { title: "Updated Hospitality Stack" });
    expect(metaRes.ok).toBe(true);
    if (!metaRes.ok) return;
    expect(metaRes.document.title).toBe("Updated Hospitality Stack");

    const modRes = updateModuleMeta(metaRes.stack, 4, "hotel-ops", {
      name: "Hotel Ops Core",
    });
    expect(modRes.ok).toBe(true);
    if (!modRes.ok) return;

    const sgCreated = createSubgraph(modRes.stack, {
      tier: 3,
      id: "amenity-domain",
      label: "Amenity Domain",
    });
    expect(sgCreated.ok).toBe(true);
    if (!sgCreated.ok) return;

    const sgRenamed = updateSubgraph(sgCreated.stack, "amenity-domain", {
      label: "Guest Amenities",
    });
    expect(sgRenamed.ok).toBe(true);
    if (!sgRenamed.ok) return;

    const nodeInSg = createNode(sgRenamed.stack, {
      tier: 3,
      graphId: "amenity-domain",
      id: "hosp:SpaAccess",
      label: "Spa Access",
    });
    expect(nodeInSg.ok).toBe(true);
    if (!nodeInSg.ok) return;

    const sgImpact = previewDeleteSubgraphImpact(nodeInSg.stack, "amenity-domain");
    expect(sgImpact?.removedNodeIds).toEqual(["hosp:SpaAccess"]);

    const sgDeleted = deleteSubgraph(nodeInSg.stack, "amenity-domain", "cascade");
    expect(sgDeleted.ok).toBe(true);
    if (!sgDeleted.ok) return;
    expect(sgDeleted.document.graphs.some((g) => g.id === "amenity-domain")).toBe(false);

    // Atomic transaction commit
    const committedTx = applyTransaction(stack, [
      {
        type: "create-subgraph",
        input: { tier: 4, id: "loyalty-kg", label: "Loyalty KG" },
      },
      {
        type: "create-node",
        input: { tier: 4, graphId: "loyalty-kg", id: "loyalty_1", label: "Platinum 1" },
      },
      {
        type: "create-edge",
        input: { source: "loyalty_1", target: "guest_jane_doe", predicate: "owl:sameAs" },
      },
    ]);
    expect(committedTx.ok).toBe(true);
    if (!committedTx.ok) return;
    expect(committedTx.document.nodes.some((n) => n.id === "loyalty_1")).toBe(true);

    // Atomic rollback: second op fails -> entire batch rolls back cleanly
    const failedTx = applyTransaction(stack, [
      {
        type: "create-node",
        input: { tier: 4, graphId: "hotel-ops", id: "temp_room", label: "Temp Room" },
      },
      {
        type: "create-edge",
        input: { source: "temp_room", target: "missing_target", predicate: "ex:bad" },
      },
    ]);
    expect(failedTx.ok).toBe(false);
    expect(composeStack(stack).document.nodes.some((n) => n.id === "temp_room")).toBe(false);
  });
});
