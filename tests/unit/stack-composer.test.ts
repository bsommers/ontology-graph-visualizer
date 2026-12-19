import { describe, expect, it } from "vitest";
import {
  TIER1_FOUNDATION_CATALOG,
  TIER2_MIDDLE_CATALOG,
  TIER3_DOMAIN_CATALOG,
  buildDefaultOntologyStack,
} from "../../src/ingest/ontologyCatalog";
import { parseOntologyModule } from "../../src/ingest/moduleLoader";
import {
  dumpStack,
  loadStackFromString,
  saveStackToJson,
} from "../../src/ingest/stackIo";
import { serializeSceneDocument } from "../../src/ingest/exportIr";
import { parseTurtleSubset } from "../../src/ingest/turtleLoader";
import { deleteNode } from "../../src/model/editorCommands";
import { validateSceneDocument } from "../../src/model/ontologyGraph";
import {
  addNodeToKnowledgeGraph,
  addOrReplaceTierModule,
  composeStack,
  createKnowledgeGraph,
  linkStackNodes,
  removeTierModule,
  reorderTierModule,
  swapFoundationModule,
  unlinkStackEdge,
} from "../../src/model/stackComposer";

describe("4-tier modular ontology stack composer & KG builder", () => {
  it("builds the Hospitality/CCO/BFO stack as the valid repository default", () => {
    const stack = buildDefaultOntologyStack();
    expect(stack.tier1Foundation.id).toBe("bfo-core");
    expect(stack.tier2Middle.map((m) => m.id)).toEqual(["cco-bridge"]);
    expect(stack.tier3Domains.map((m) => m.id)).toEqual([
      "hosp-domain",
      "iot-sec-domain",
    ]);
    expect(stack.tier4Graphs.map((m) => m.id)).toEqual([
      "hotel-ops",
      "smart-building-iot",
      "security-network",
    ]);

    const composed = composeStack(stack);
    expect(composed.prunedEdges).toHaveLength(0);
    expect(validateSceneDocument(composed.document).ok).toBe(true);
  });

  it("freely appends or replaces Tier 2 Middle and Tier 3 Domain ontologies", () => {
    let stack = buildDefaultOntologyStack();

    const provoEntry = TIER2_MIDDLE_CATALOG.find(
      (entry) => entry.module.id === "provo-middle",
    )!;
    stack = addOrReplaceTierModule(
      stack,
      2,
      provoEntry.module,
      "append",
      provoEntry.bridgeLinks,
    );
    expect(stack.tier2Middle.map((m) => m.id)).toEqual([
      "cco-bridge",
      "provo-middle",
    ]);

    const healthcareEntry = TIER3_DOMAIN_CATALOG.find(
      (entry) => entry.module.id === "healthcare-domain",
    )!;
    stack = addOrReplaceTierModule(
      stack,
      3,
      healthcareEntry.module,
      "append",
      healthcareEntry.bridgeLinks,
    );

    const composedAppended = composeStack(stack);
    expect(validateSceneDocument(composedAppended.document).ok).toBe(true);
    expect(
      composedAppended.document.nodes.some((n) => n.id === "med:Patient" && n.tier === 3),
    ).toBe(true);
    expect(
      composedAppended.document.edges.some(
        (e) => e.source === "med:Patient" && e.target === "cco:Person",
      ),
    ).toBe(true);

    // Replace Tier 3 domains entirely with Supply Chain domain
    const supplyEntry = TIER3_DOMAIN_CATALOG.find(
      (entry) => entry.module.id === "supply-chain-domain",
    )!;
    const replaced = addOrReplaceTierModule(
      stack,
      3,
      supplyEntry.module,
      "replace",
      supplyEntry.bridgeLinks,
    );
    expect(replaced.tier3Domains.map((m) => m.id)).toEqual(["supply-chain-domain"]);
    const composedReplaced = composeStack(replaced);
    expect(validateSceneDocument(composedReplaced.document).ok).toBe(true);
    expect(composedReplaced.prunedEdges.length).toBeGreaterThan(0);

    // Remove a module cleanly
    const removed = removeTierModule(replaced, 2, "provo-middle");
    expect(removed.tier2Middle.map((m) => m.id)).toEqual(["cco-bridge"]);
  });

  it("loads arbitrary external Turtle modules into Tier 2 or Tier 3 and links them", () => {
    const ttlModule = `
@prefix fin: <https://example.org/fin#> .
@prefix cco: <https://example.org/cco#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .

fin:BankAccount a owl:Class ;
  rdfs:label "Bank Account" ;
  rdfs:subClassOf cco:InformationContentEntity .

fin:AccountHolder a owl:Class ;
  rdfs:label "Account Holder" ;
  rdfs:subClassOf cco:Person .
`;

    const parsed = parseOntologyModule(ttlModule, 3, {
      moduleId: "finance-domain",
      moduleName: "Finance Domain Ontology",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.module.tier).toBe(3);
    expect(parsed.value.module.nodes.map((n) => n.id).sort()).toEqual([
      "fin:AccountHolder",
      "fin:BankAccount",
    ]);
    expect(
      parsed.value.externalLinks.some(
        (e) => e.source === "fin:AccountHolder" && e.target === "cco:Person",
      ),
    ).toBe(true);

    const stack = addOrReplaceTierModule(
      buildDefaultOntologyStack(),
      3,
      parsed.value.module,
      "append",
      parsed.value.externalLinks,
    );
    const composed = composeStack(stack);
    expect(validateSceneDocument(composed.document).ok).toBe(true);
    expect(
      composed.document.nodes.some(
        (n) => n.id === "fin:AccountHolder" && n.tier === 3,
      ),
    ).toBe(true);
  });

  it("allows swapping Tier 1 BFO for an alternative foundation and prunes orphaned links", () => {
    const defaultStack = buildDefaultOntologyStack();
    const dolceEntry = TIER1_FOUNDATION_CATALOG.find(
      (entry) => entry.module.id === "dolce-lite",
    )!;

    let swapped = swapFoundationModule(defaultStack, dolceEntry.module);
    swapped = {
      ...swapped,
      crossLayerLinks: [...swapped.crossLayerLinks, ...dolceEntry.bridgeLinks],
    };

    const composed = composeStack(swapped);
    expect(validateSceneDocument(composed.document).ok).toBe(true);
    expect(composed.document.nodes.some((n) => n.id === "dolce:PhysicalObject")).toBe(
      true,
    );
    expect(composed.document.nodes.some((n) => n.id === "bfo:MaterialEntity")).toBe(
      false,
    );
    expect(composed.prunedEdges.length).toBeGreaterThan(0);
    expect(
      composed.document.edges.some(
        (e) => e.source === "cco:Facility" && e.target === "dolce:PhysicalObject",
      ),
    ).toBe(true);
  });

  it("creates new Tier 4 Knowledge Graphs, adds typed nodes, links across KGs, and rejects invalid links", () => {
    let stack = buildDefaultOntologyStack();

    const kgRes = createKnowledgeGraph(stack, {
      label: "Guest Loyalty KG",
      domain: "loyalty",
    });
    expect(kgRes.ok).toBe(true);
    if (!kgRes.ok) return;
    stack = kgRes.stack;

    expect(stack.tier4Graphs.some((g) => g.id === "guest-loyalty-kg")).toBe(true);

    const nodeRes = addNodeToKnowledgeGraph(stack, {
      graphId: "guest-loyalty-kg",
      label: "Gold Tier Account 8841",
      kind: "instance",
      typeTargetId: "hosp:Guest",
    });
    expect(nodeRes.ok).toBe(true);
    if (!nodeRes.ok) return;
    stack = nodeRes.stack;

    const addedNode = stack.tier4Graphs
      .find((g) => g.id === "guest-loyalty-kg")!
      .nodes[0];
    expect(addedNode.tier).toBe(4);

    // Link across two different Tier 4 Knowledge Graphs
    const linkRes = linkStackNodes(stack, {
      source: addedNode.id,
      target: "guest_jane_doe",
      predicate: "owl:sameAs",
    });
    expect(linkRes.ok).toBe(true);
    if (!linkRes.ok) return;
    stack = linkRes.stack;

    const composed = composeStack(stack);
    expect(validateSceneDocument(composed.document).ok).toBe(true);
    const sameAsEdge = composed.document.edges.find(
      (e) =>
        e.source === addedNode.id &&
        e.target === "guest_jane_doe" &&
        e.predicate === "owl:sameAs",
    );
    expect(sameAsEdge).toBeDefined();

    // Unlink cleanly
    if (sameAsEdge) {
      const unlinked = unlinkStackEdge(stack, sameAsEdge.id);
      const afterUnlink = composeStack(unlinked);
      expect(
        afterUnlink.document.edges.some((e) => e.id === sameAsEdge.id),
      ).toBe(false);
    }

    // Negative validations
    expect(createKnowledgeGraph(stack, { label: "   " }).ok).toBe(false);
    expect(
      addNodeToKnowledgeGraph(stack, {
        graphId: "missing-kg",
        label: "Orphan",
      }).ok,
    ).toBe(false);
    expect(
      linkStackNodes(stack, {
        source: "missing-src",
        target: "guest_jane_doe",
        predicate: "owl:sameAs",
      }).ok,
    ).toBe(false);
    expect(
      linkStackNodes(stack, {
        source: "guest_jane_doe",
        target: "Room_204",
        predicate: "   ",
      }).ok,
    ).toBe(false);
  });

  it("saves, loads, and dumps stacks across stack-json, scene-ir, turtle, and summary formats", () => {
    let stack = buildDefaultOntologyStack();
    const healthcare = TIER3_DOMAIN_CATALOG.find(
      (entry) => entry.module.id === "healthcare-domain",
    )!;
    stack = addOrReplaceTierModule(
      stack,
      3,
      healthcare.module,
      "append",
      healthcare.bridgeLinks,
    );

    const savedJson = saveStackToJson(stack);
    const reloaded = loadStackFromString(savedJson);
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      expect(reloaded.value.tier3Domains.map((m) => m.id)).toContain(
        "healthcare-domain",
      );
      expect(composeStack(reloaded.value).document.nodes.length).toBe(
        composeStack(stack).document.nodes.length,
      );
    }

    // Load from Scene IR JSON
    const sceneIr = dumpStack(stack, "scene-ir");
    expect(sceneIr).toBe(serializeSceneDocument(composeStack(stack).document));
    expect(loadStackFromString(sceneIr).ok).toBe(true);

    // Dump to Turtle and verify it parses cleanly back into a stack
    const ttlDump = dumpStack(stack, "turtle");
    expect(parseTurtleSubset(ttlDump).ok).toBe(true);
    expect(loadStackFromString(ttlDump).ok).toBe(true);

    // Summary dump
    const summaryDump = dumpStack(stack, "summary");
    expect(summaryDump).toContain("Tier 1 - BFO / Foundation");
    expect(summaryDump).toContain("Tier 3 - Domain Ontologies");
    expect(summaryDump).toContain("Healthcare Clinical Domain");

    // Reject oversized & malformed stack payloads
    expect(loadStackFromString(savedJson, { maxPayloadBytes: 32 }).ok).toBe(false);
    expect(loadStackFromString("{bad json").ok).toBe(false);
    expect(loadStackFromString("").ok).toBe(false);
    expect(
      loadStackFromString(
        JSON.stringify({ schemaVersion: "stack-1.0.0", stack: { bad: true } }),
      ).ok,
    ).toBe(false);

    // Round-trip preserves manualOffsets & deleteNode prunes deleted node offsets
    const withOffsets = {
      ...stack,
      manualOffsets: { Room_204: { dx: 42.5, dz: -18 } },
    };
    const jsonWithOffsets = saveStackToJson(withOffsets);
    const parsedOffsets = loadStackFromString(jsonWithOffsets);
    expect(parsedOffsets.ok).toBe(true);
    if (parsedOffsets.ok) {
      expect(parsedOffsets.value.manualOffsets).toEqual({
        Room_204: { dx: 42.5, dz: -18 },
      });
      const delRes = deleteNode(parsedOffsets.value, "Room_204", "cascade");
      expect(delRes.ok).toBe(true);
      if (delRes.ok) {
        expect(delRes.stack.manualOffsets?.["Room_204"]).toBeUndefined();
      }
    }

    // Rejects malformed manualOffsets in stack JSON
    expect(
      loadStackFromString(
        JSON.stringify({
          schemaVersion: "stack-1.0.0",
          stack: { ...stack, manualOffsets: { bad: { dx: "nope", dz: 0 } } },
        }),
      ).ok,
    ).toBe(false);
  });
});

describe("reorderTierModule", () => {
  it("swaps neighbours without mutating the input or touching module contents", () => {
    const stack = {
      ...buildDefaultOntologyStack(),
      manualOffsets: { Room_204: { dx: 3, dz: -2 } },
    };
    const original = [...stack.tier4Graphs];
    const res = reorderTierModule(stack, 4, original[1].id, "up");
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }
    expect(res.stack).not.toBe(stack);
    expect(stack.tier4Graphs).toEqual(original);
    expect(res.stack.tier4Graphs[0]).toBe(original[1]);
    expect(res.stack.tier4Graphs[1]).toBe(original[0]);
    expect(res.stack.tier4Graphs[2]).toBe(original[2]);
    expect(res.stack.manualOffsets).toBe(stack.manualOffsets);
    expect(res.stack.tier1Foundation).toBe(stack.tier1Foundation);
    expect(res.stack.crossLayerLinks).toBe(stack.crossLayerLinks);

    const composedIds = (s: typeof stack) =>
      composeStack(s).document.nodes.map((n) => `${n.tier}:${n.graphId}:${n.id}`).sort();
    expect(composedIds(res.stack as typeof stack)).toEqual(composedIds(stack));
  });

  it("returns the same stack at a boundary and rejects bad input", () => {
    const stack = buildDefaultOntologyStack();
    const boundary = reorderTierModule(stack, 4, stack.tier4Graphs[0].id, "up");
    expect(boundary.ok && boundary.stack).toBe(stack);
    expect(reorderTierModule(stack, 3, "hotel-ops", "down").ok).toBe(false);
    expect(
      reorderTierModule(stack, 1 as unknown as 2, "bfo-core", "down").ok,
    ).toBe(false);
  });
});

describe("reordered stacks", () => {
  it("keeps Tier 2, 3 and 4 module order through save and load", () => {
    const extra = TIER2_MIDDLE_CATALOG.find((e) => e.module.id !== "cco-bridge")!;
    let stack = addOrReplaceTierModule(
      buildDefaultOntologyStack(),
      2,
      extra.module,
      "append",
      extra.bridgeLinks,
    );
    for (const tier of [2, 3, 4] as const) {
      const modules =
        tier === 2 ? stack.tier2Middle : tier === 3 ? stack.tier3Domains : stack.tier4Graphs;
      const res = reorderTierModule(stack, tier, modules[0].id, "down");
      expect(res.ok).toBe(true);
      if (res.ok) {
        stack = res.stack;
      }
    }
    const reloaded = loadStackFromString(saveStackToJson(stack));
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) {
      return;
    }
    const ids = (mods: readonly { readonly id: string }[]) => mods.map((m) => m.id);
    expect(ids(reloaded.value.tier2Middle)).toEqual([extra.module.id, "cco-bridge"]);
    expect(ids(reloaded.value.tier3Domains)).toEqual(["iot-sec-domain", "hosp-domain"]);
    expect(ids(reloaded.value.tier4Graphs)).toEqual(ids(stack.tier4Graphs));
  });

  it("composes the earlier module's definition of a shared node id (DATA-02-A1)", () => {
    const base = buildDefaultOntologyStack();
    const [first, second] = base.tier4Graphs;
    const shared = first.nodes[0];
    const stack = {
      ...base,
      tier4Graphs: [
        first,
        {
          ...second,
          nodes: [...second.nodes, { ...shared, label: "Other definition", graphId: second.id }],
        },
      ],
    };
    const labelOf = (s: typeof stack) =>
      composeStack(s).document.nodes.find((n) => n.id === shared.id)?.label;
    expect(labelOf(stack)).toBe(shared.label);

    const res = reorderTierModule(stack, 4, second.id, "up");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(labelOf(res.stack as typeof stack)).toBe("Other definition");
    }
  });
});
