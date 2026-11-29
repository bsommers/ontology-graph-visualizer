import { describe, expect, it } from "vitest";
import {
  dumpStack,
  loadStackFromString,
} from "../../src/ingest/stackIo";
import {
  OGV_NAMESPACE,
  parseTurtleSubset,
} from "../../src/ingest/turtleLoader";
import { composeStack, type OntologyStackState } from "../../src/model/stackComposer";

function makeCustomCrossTierStack(): OntologyStackState {
  return {
    id: "custom-roundtrip-stack",
    title: "Custom Roundtrip Stack",
    tier1Foundation: {
      id: "t1-custom",
      name: "Tier 1",
      tier: 1,
      graphs: [{ id: "g1-custom", label: "Custom Foundation", tier: 1 }],
      nodes: [
        {
          id: "EntityRoot",
          label: "Entity Root",
          tier: 1,
          graphId: "g1-custom",
          kind: "class",
        },
      ],
      edges: [],
    },
    tier2Middle: [],
    tier3Domains: [
      {
        id: "t3-custom",
        name: "Tier 3",
        tier: 3,
        graphs: [{ id: "g3-hospitality", label: "Hospitality", tier: 3 }],
        nodes: [
          {
            id: "GuestClass",
            label: "Guest Class",
            tier: 3,
            graphId: "g3-hospitality",
            kind: "class",
            constraints: ["Guests must hold a valid reservation"],
          },
        ],
        edges: [],
      },
    ],
    tier4Graphs: [
      {
        id: "t4-custom",
        name: "Tier 4",
        tier: 4,
        graphs: [{ id: "g4-events", label: "Hotel Events", tier: 4 }],
        nodes: [
          {
            id: "check_in_01",
            label: "Check-In Event #1",
            tier: 4,
            graphId: "g4-events",
            kind: "event",
          },
          {
            id: "_:b1",
            label: "Anonymous Session",
            tier: 4,
            graphId: "g4-events",
            kind: "instance",
          },
        ],
        edges: [
          {
            id: "e-bnode",
            source: "check_in_01",
            target: "_:b1",
            predicate: "hosp:sessionRef",
            directed: true,
          },
        ],
      },
    ],
    crossLayerLinks: [
      {
        id: "e-inst-to-class",
        source: "check_in_01",
        target: "GuestClass",
        predicate: "rdf:type",
        directed: true,
      },
      {
        id: "e-class-to-root",
        source: "GuestClass",
        target: "EntityRoot",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  };
}

describe("Turtle serialization and parser round-trip hardening", () => {
  it("resolves target tier prefixes accurately and omits invalid @prefix _: for blank nodes", () => {
    const stack = makeCustomCrossTierStack();
    const strictTtl = dumpStack(stack, "turtle");

    // Target node tier prefixes resolved from nodeTierMap, not source defaultPrefix
    expect(strictTtl).toContain("inst:check_in_01");
    expect(strictTtl).toContain("rdf:type hosp:GuestClass");
    expect(strictTtl).toContain("rdfs:subClassOf bfo:EntityRoot");
    expect(strictTtl).not.toContain("inst:GuestClass");
    expect(strictTtl).not.toContain("hosp:EntityRoot");

    // Named blank node preserved verbatim without @prefix _:
    expect(strictTtl).toContain("_:b1\n");
    expect(strictTtl).toContain("hosp:sessionRef _:b1");
    expect(strictTtl).not.toContain("@prefix _:");

    // Strict default export contains zero ogv: metadata
    expect(strictTtl).not.toContain("ogv:");
    expect(strictTtl).not.toContain(OGV_NAMESPACE);

    const parsedStrict = parseTurtleSubset(strictTtl);
    expect(parsedStrict.ok).toBe(true);
    if (parsedStrict.ok) {
      expect(parsedStrict.value.nodes.some((n) => n.id === "_:b1")).toBe(true);
    }
  });

  it("supports opt-in ogv:* metadata export and lossless tier/graphId/nodeKind re-import", () => {
    const stack = makeCustomCrossTierStack();
    const ogvTtl = dumpStack(stack, "turtle", { includeOgvMetadata: true });

    expect(ogvTtl).toContain(`@prefix ogv: <${OGV_NAMESPACE}> .`);
    expect(ogvTtl).toContain("ogv:tier 4");
    expect(ogvTtl).toContain('ogv:graphId "g4-events"');
    expect(ogvTtl).toContain('ogv:nodeKind "event"');

    const parsed = parseTurtleSubset(ogvTtl);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const nodeById = new Map(parsed.value.nodes.map((n) => [n.id, n]));
    const checkIn = nodeById.get("inst:check_in_01");
    expect(checkIn?.tier).toBe(4);
    expect(checkIn?.graphId).toBe("g4-events");
    expect(checkIn?.kind).toBe("event");
    expect(checkIn?.properties?.["ogv:tier"]).toBeUndefined();
    expect(checkIn?.properties?.["ogv:graphId"]).toBeUndefined();
    expect(checkIn?.properties?.["ogv:nodeKind"]).toBeUndefined();

    const entityRoot = nodeById.get("bfo:EntityRoot");
    expect(entityRoot?.tier).toBe(1);
    expect(entityRoot?.graphId).toBe("g1-custom");

    const reloadedStack = loadStackFromString(ogvTtl);
    expect(reloadedStack.ok).toBe(true);
    if (reloadedStack.ok) {
      expect(composeStack(reloadedStack.value).document.graphs.map((g) => g.id)).toContain(
        "g4-events",
      );
    }
  });

  it("parses bounded [ ... ] SHACL property shapes, OWL restrictions, and trailing semicolons", () => {
    const ttl = `
@prefix rdf:   <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs:  <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl:   <http://www.w3.org/2002/07/owl#> .
@prefix sh:    <http://www.w3.org/ns/shacl#> .
@prefix hosp:  <https://example.org/hosp/> .
@prefix shacl: <https://example.org/shacl/> .
@prefix inst:  <https://example.org/inst/> .

shacl:RoomShape a sh:NodeShape ;
  rdfs:label "Room Shape" ;
  sh:property [
    sh:path hosp:roomNumber ;
    sh:minCount 1 ;
    sh:message "Room number required" ;
  ] .

hosp:Suite a owl:Class ;
  rdfs:label "Suite" ;
  rdfs:subClassOf [
    a owl:Restriction ;
    owl:onProperty hosp:hasRoom ;
    owl:someValuesFrom hosp:Room
  ] .

inst:Booking_100 a hosp:Reservation ;
  rdfs:label "Booking 100" ;
  hosp:metadata [ rdfs:label "POS Metadata" ; hosp:channel "web" ] .

[ a hosp:Guest ; rdfs:label "Walk-in Guest" ] .
`;

    const parsed = parseTurtleSubset(ttl);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const nodeById = new Map(parsed.value.nodes.map((n) => [n.id, n]));
    const roomShape = nodeById.get("shacl:RoomShape");
    expect(roomShape?.constraints?.[0]).toContain("sh:path hosp:roomNumber");
    expect(roomShape?.constraints?.[0]).toContain("sh:minCount 1");
    expect(roomShape?.constraints?.[0]).toContain("Room number required");

    const suite = nodeById.get("hosp:Suite");
    expect(suite?.tier).toBe(3);
    expect(suite?.kind).toBe("class");
    expect(suite?.constraints?.[0]).toContain("owl:Restriction");
    expect(suite?.constraints?.[0]).toContain("owl:onProperty hosp:hasRoom");

    // Non-SHACL/non-Restriction blank node creates an accessible metadata node & edge
    const bookingEdges = parsed.value.edges.filter(
      (e) => e.source === "inst:Booking_100" && e.predicate === "hosp:metadata",
    );
    expect(bookingEdges.length).toBe(1);
    const metaNode = nodeById.get(bookingEdges[0].target);
    expect(metaNode?.label).toBe("POS Metadata");

    // Top-level blank node subject parsed cleanly
    expect(
      parsed.value.nodes.some((n) => n.label === "Walk-in Guest"),
    ).toBe(true);
  });
});
