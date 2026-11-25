import { describe, expect, it } from "vitest";
import * as THREE from "three";
import * as lumagridTransforms from "lumagrid/transforms";
import { ONTOLOGY_TIERS, validateGraphModel } from "../../src/index";

describe("scaffold smoke checks", () => {
  it("exposes the 4 canonical ontology tiers in sequential order", () => {
    expect(ONTOLOGY_TIERS).toHaveLength(4);
    expect(ONTOLOGY_TIERS.map((t) => t.tier)).toEqual([1, 2, 3, 4]);
    expect(ONTOLOGY_TIERS.map((t) => t.label)).toEqual([
      "Tier 1 - BFO Ontology",
      "Tier 2 - Middle Tier",
      "Tier 3 - Domain Ontologies",
      "Tier 4 - Graphs, KGs, schemas, etc",
    ]);
  });

  it("loads Three.js core primitives and validates an empty graph", () => {
    expect(typeof THREE.Scene).toBe("function");
    expect(typeof THREE.Vector3).toBe("function");
    expect(validateGraphModel({ nodes: [], edges: [] })).toEqual({
      ok: true,
      errors: [],
    });
  });

  it("resolves lumagrid transforms cleanly", () => {
    expect(Object.keys(lumagridTransforms).length).toBeGreaterThan(0);
  });
});
