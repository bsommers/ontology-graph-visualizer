import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEARCH_FILTER,
  MAX_VISIBLE_SEARCH_MATCHES,
  extractDistinctPredicates,
  filterSceneEntities,
  findActiveIndex,
  getMatchWindowStart,
  isSearchFilterActive,
  searchTargetKey,
  stepMatchIndex,
  type SearchJumpTarget,
  type SceneSearchFilter,
} from "../../src/model/searchFilter";
import type { OntologySceneDocument } from "../../src/model/ontologyGraph";

const DOC: OntologySceneDocument = {
  schemaVersion: "1.0.0",
  id: "search-fixture",
  title: "Search fixture",
  graphs: [
    { id: "upper", label: "Upper", tier: 1 },
    { id: "domain-g", label: "Domain", tier: 3 },
    { id: "ops-kg", label: "Ops", tier: 4 },
  ],
  nodes: [
    {
      id: "bfo:Entity",
      label: "Entity",
      tier: 1,
      graphId: "upper",
      kind: "class",
      uri: "http://example.org/upper/entity",
    },
    { id: "hosp:Room", label: "Room", tier: 3, graphId: "domain-g", kind: "class" },
    { id: "Room_1", label: "", tier: 4, graphId: "ops-kg", kind: "instance" },
    { id: "Sensor_1", label: "Sensor [A] (beta) *", tier: 4, graphId: "ops-kg", kind: "event" },
  ],
  edges: [
    {
      id: "e-sub",
      source: "hosp:Room",
      target: "bfo:Entity",
      predicate: "rdfs:subClassOf",
      label: "subclass of",
    },
    { id: "e-type", source: "Room_1", target: "hosp:Room", predicate: "rdf:type" },
    { id: "e-mon", source: "Sensor_1", target: "Room_1", predicate: "hosp:monitors" },
    { id: "e-dangling", source: "Sensor_1", target: "Missing", predicate: "hosp:monitors" },
  ],
};

function search(overrides: Partial<SceneSearchFilter>) {
  return filterSceneEntities(DOC, { ...DEFAULT_SEARCH_FILTER, ...overrides });
}

const EMPTY_RESULT = {
  matchedNodeIds: [],
  matchedEdgeIds: [],
  highlightNodeIds: [],
  highlightEdgeIds: [],
  jumpTargets: [],
};

describe("UX-01 scene search and filter", () => {
  it("returns five empty arrays for an inactive filter", () => {
    expect(isSearchFilterActive(DEFAULT_SEARCH_FILTER)).toBe(false);
    expect(search({})).toEqual(EMPTY_RESULT);
    expect(search({ query: "   " })).toEqual(EMPTY_RESULT);
  });

  it("matches label, id, uri, graphId and kind case-insensitively", () => {
    expect(search({ query: "SENSOR" }).matchedNodeIds).toEqual(["Sensor_1"]);
    expect(search({ query: "BFO:ent" }).matchedNodeIds).toEqual(["bfo:Entity"]);
    expect(search({ query: "example.org/UPPER" }).matchedNodeIds).toEqual(["bfo:Entity"]);
    expect(search({ query: "OPS-KG" }).matchedNodeIds).toEqual(["Room_1", "Sensor_1"]);
    expect(search({ query: "Event" }).matchedNodeIds).toEqual(["Sensor_1"]);
  });

  it("matches regular-expression metacharacters literally without throwing", () => {
    for (const query of ["[", "(", "*"]) {
      expect(search({ query }).matchedNodeIds).toEqual(["Sensor_1"]);
      expect(search({ query }).matchedEdgeIds).toEqual([]);
    }
    expect(search({ query: "." }).matchedNodeIds).toEqual(["bfo:Entity"]);
  });

  it("filters by tier alone, lighting only edges inside that tier", () => {
    const result = search({ tier: 4 });
    expect(result.matchedNodeIds.join(",")).toBe("Room_1,Sensor_1");
    expect(result.matchedEdgeIds).toEqual([]);
    expect(result.highlightNodeIds).toEqual(["Room_1", "Sensor_1"]);
    expect(result.highlightEdgeIds).toEqual(["e-mon"]);
    expect(result.jumpTargets.map((t) => t.kind)).toEqual(["node", "node"]);
  });

  it("filters by predicate alone, listing edges and lighting their endpoints", () => {
    const result = search({ predicate: "hosp:monitors" });
    expect(result.matchedNodeIds).toEqual([]);
    expect(result.matchedEdgeIds).toEqual(["e-mon"]);
    expect(result.highlightNodeIds).toEqual(["Sensor_1", "Room_1"]);
    expect(result.highlightEdgeIds).toEqual(["e-mon"]);
  });

  it("combines query, tier and predicate with AND", () => {
    const predicate = "rdfs:subClassOf";
    expect(search({ query: "room", tier: 1, predicate }).matchedEdgeIds).toEqual(["e-sub"]);
    expect(search({ query: "room", tier: 1, predicate }).matchedNodeIds).toEqual([]);
    expect(search({ query: "room", tier: 4, predicate }).matchedEdgeIds).toEqual([]);
    expect(search({ query: "sensor", tier: 1, predicate }).matchedEdgeIds).toEqual([]);

    const tierAndQuery = search({ query: "room", tier: 4 });
    expect(tierAndQuery.matchedNodeIds).toEqual(["Room_1"]);
    expect(tierAndQuery.matchedEdgeIds).toEqual(["e-type", "e-mon"]);
  });

  it("orders jump targets nodes first and aims edge targets at the source", () => {
    const result = search({ query: "room" });
    expect(result.jumpTargets.map((t) => t.id)).toEqual([
      "hosp:Room",
      "Room_1",
      "e-sub",
      "e-type",
      "e-mon",
    ]);
    expect(result.highlightNodeIds).toEqual(["hosp:Room", "Room_1", "bfo:Entity", "Sensor_1"]);
    expect(result.jumpTargets[3]).toEqual({
      kind: "edge",
      id: "e-type",
      nodeId: "Room_1",
      tier: 4,
      revealTiers: [4, 3],
      label: "rdf:type",
    });
    expect(result.jumpTargets[4]?.revealTiers).toEqual([4]);
  });

  it("never yields a blank label", () => {
    const labels = new Map(search({ query: "room" }).jumpTargets.map((t) => [t.id, t.label]));
    expect(labels.get("Room_1")).toBe("Room_1");
    expect(labels.get("e-type")).toBe("rdf:type");
    expect(labels.get("e-sub")).toBe("subclass of");
  });

  it("handles an empty document and does not mutate its input", () => {
    const empty: OntologySceneDocument = { ...DOC, graphs: [], nodes: [], edges: [] };
    expect(filterSceneEntities(empty, { query: "room", tier: 4, predicate: "all" })).toEqual(
      EMPTY_RESULT,
    );
    expect(extractDistinctPredicates(empty)).toEqual([]);

    const before = JSON.stringify(DOC);
    search({ query: "room", tier: 4 });
    extractDistinctPredicates(DOC);
    expect(JSON.stringify(DOC)).toBe(before);
  });

  it("lists distinct predicates in code-unit order", () => {
    expect(extractDistinctPredicates(DOC)).toEqual([
      "hosp:monitors",
      "rdf:type",
      "rdfs:subClassOf",
    ]);
    const mixedCase = {
      ...DOC,
      edges: DOC.edges.slice(0, 2).map((edge, i) => ({ ...edge, predicate: i ? "Zeta" : "alpha" })),
    };
    expect(extractDistinctPredicates(mixedCase)).toEqual(["Zeta", "alpha"]);
  });
});

describe("UX-01 match cycling", () => {
  it("steps the active match and wraps at both ends", () => {
    expect(stepMatchIndex(-1, 0, 1)).toBe(-1);
    expect(stepMatchIndex(2, 0, -1)).toBe(-1);
    expect(stepMatchIndex(-1, 3, 1)).toBe(0);
    expect(stepMatchIndex(-1, 3, -1)).toBe(2);
    expect(stepMatchIndex(2, 3, 1)).toBe(0);
    expect(stepMatchIndex(0, 3, -1)).toBe(2);
    expect(stepMatchIndex(0, 1, 1)).toBe(0);
  });

  it("keeps the active row inside the visible window", () => {
    expect(MAX_VISIBLE_SEARCH_MATCHES).toBe(50);
    expect(getMatchWindowStart(-1, 120)).toBe(0);
    expect(getMatchWindowStart(49, 120)).toBe(0);
    expect(getMatchWindowStart(50, 120)).toBe(1);
    expect(getMatchWindowStart(119, 120)).toBe(70);
  });
});

describe("CR-01 search tolerates malformed field values", () => {
  const MALFORMED = {
    ...DOC,
    nodes: [
      { id: "m-null-uri", label: "NullUri", tier: 1, graphId: "upper", uri: null },
      { id: "m-num-uri", label: "NumUri", tier: 1, graphId: "upper", uri: 42 },
      { id: "m-kind", label: "KindSeven", tier: 3, graphId: "domain-g", kind: 7 },
      { id: "m-label", label: 5, tier: 4, graphId: "ops-kg" },
    ],
    edges: [
      { id: "m-e-null", source: "m-null-uri", target: "m-num-uri", predicate: "ex:a", label: null },
      { id: "m-e-num", source: "m-kind", target: "m-label", predicate: "ex:b", label: 7 },
    ],
  } as unknown as OntologySceneDocument;

  const run = (overrides: Partial<SceneSearchFilter>) =>
    filterSceneEntities(MALFORMED, { ...DEFAULT_SEARCH_FILTER, ...overrides });

  it("never throws for a query, a tier-only filter or a predicate-only filter", () => {
    expect(() => run({ query: "zzz" })).not.toThrow();
    expect(() => run({ tier: 3 })).not.toThrow();
    expect(() => run({ predicate: "ex:a" })).not.toThrow();
    expect(run({ query: "zzz" })).toEqual(EMPTY_RESULT);
  });

  it("searches string values only: numbers are not stringified (CR-01-A4)", () => {
    expect(run({ query: "42" }).matchedNodeIds).toEqual([]);
    expect(run({ query: "m-null-uri" }).matchedNodeIds).toEqual(["m-null-uri"]);
  });

  it("falls back to the id or predicate when a label is not a string", () => {
    const node = run({ query: "m-label" }).jumpTargets.find((t) => t.kind === "node");
    expect(node?.label).toBe("m-label");
    const edge = run({ predicate: "ex:b" }).jumpTargets.find((t) => t.kind === "edge");
    expect(edge?.label).toBe("ex:b");
  });
});

describe("active match identity (WR-02)", () => {
  const target = (kind: "node" | "edge", id: string): SearchJumpTarget => ({
    kind,
    id,
    nodeId: id,
    tier: 4,
    revealTiers: [4],
    label: id,
  });

  it("searchTargetKey separates a node from an edge with the same id and is stable", () => {
    expect(searchTargetKey(target("node", "x"))).not.toBe(searchTargetKey(target("edge", "x")));
    expect(searchTargetKey(target("node", "x"))).toBe(searchTargetKey(target("node", "x")));
  });

  it("findActiveIndex follows the entity and returns -1 when it is absent", () => {
    const a = target("node", "a");
    const b = target("node", "b");
    const c = target("edge", "c");
    const key = searchTargetKey(b);
    expect(findActiveIndex([a, b, c], key)).toBe(1);
    expect(findActiveIndex([c, b, a], key)).toBe(1);
    expect(findActiveIndex([b, c, a], key)).toBe(0);
    expect(findActiveIndex([a, c], key)).toBe(-1);
    expect(findActiveIndex([a, b, c], null)).toBe(-1);
  });
});
