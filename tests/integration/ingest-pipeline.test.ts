import { afterEach, describe, expect, it } from "vitest";
import { runExportCli } from "../../scripts/export-ir";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { parseJsonIr } from "../../src/ingest/loader";
import { buildDefaultOntologyStack } from "../../src/ingest/ontologyCatalog";
import { dumpStack, loadStackFromString } from "../../src/ingest/stackIo";
import { roundTripSceneDocument, serializeSceneDocument } from "../../src/ingest/exportIr";
import { parseTurtleSubset, turtleLoader } from "../../src/ingest/turtleLoader";
import { computeSceneLayout } from "../../src/layout/plateTreeLayout";
import { composeStack } from "../../src/model/stackComposer";
import { validateSceneDocument, type OntologyTier } from "../../src/model/ontologyGraph";

interface FsModule {
  mkdtempSync(prefix: string): string;
  readFileSync(path: string, encoding: "utf8"): string;
  rmSync(path: string, options?: { readonly recursive?: boolean; readonly force?: boolean }): void;
  writeFileSync(path: string, data: string, encoding: "utf8"): void;
}

interface OsModule {
  tmpdir(): string;
}

interface PathModule {
  join(...paths: string[]): string;
}

async function loadNodeModule<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const fsMod = await loadNodeModule<FsModule>("node:fs");
const osMod = await loadNodeModule<OsModule>("node:os");
const pathMod = await loadNodeModule<PathModule>("node:path");

const HOSPITALITY_TTL_FIXTURE = `
# 4-Tier Hospitality, IT & Security Ontology Subset
@prefix rdf:   <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs:  <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl:   <http://www.w3.org/2002/07/owl#> .
@prefix xsd:   <http://www.w3.org/2001/XMLSchema#> .
@prefix sh:    <http://www.w3.org/ns/shacl#> .
@prefix bfo:   <https://example.org/ontology/bfo/> .
@prefix cco:   <https://example.org/ontology/cco/> .
@prefix hosp:  <https://example.org/ontology/hosp/> .
@prefix shacl: <https://example.org/ontology/shacl/> .
@prefix inst:  <https://example.org/ontology/inst/> .

# Tier 1 — BFO
bfo:Continuant a owl:Class ;
  rdfs:label "Continuant"@en ;
  rdfs:comment "Entity persisting through time." .

bfo:MaterialEntity a owl:Class ;
  rdfs:subClassOf bfo:Continuant ;
  rdfs:label "MaterialEntity" .

bfo:InformationContentEntity a owl:Class ;
  rdfs:subClassOf bfo:Continuant ;
  rdfs:label "InformationContentEntity" .

# Tier 2 — CCO
cco:Person a owl:Class ;
  rdfs:subClassOf bfo:MaterialEntity ;
  rdfs:label "Person" .

cco:Facility a owl:Class ;
  rdfs:subClassOf bfo:MaterialEntity ;
  rdfs:label "Facility" .

cco:IoTDevice a owl:Class ;
  rdfs:subClassOf bfo:MaterialEntity ;
  rdfs:label "IoTDevice" .

cco:AuthenticationToken a owl:Class ;
  rdfs:subClassOf bfo:InformationContentEntity ;
  rdfs:label "AuthenticationToken" .

cco:AccessControlPolicy a owl:Class ;
  rdfs:subClassOf bfo:InformationContentEntity ;
  rdfs:label "AccessControlPolicy" .

# Tier 3 — Hospitality & IoT/Security Domain
hosp:Guest a owl:Class ;
  rdfs:subClassOf cco:Person ;
  rdfs:label "Guest" .

hosp:Room a owl:Class ;
  rdfs:subClassOf cco:Facility ;
  rdfs:label "Room" .

hosp:SmartLock a owl:Class ;
  rdfs:subClassOf cco:IoTDevice ;
  rdfs:label "SmartLock" .

hosp:MobileKey a owl:Class ;
  rdfs:subClassOf cco:AuthenticationToken ;
  rdfs:label "MobileKey" .

shacl:HospitalityRules a sh:NodeShape ;
  rdfs:subClassOf cco:AccessControlPolicy ;
  rdfs:label "HospitalityRules (SHACL)" ;
  hosp:rejectHttpCode "422"^^xsd:integer .

# Tier 4 — Instance Knowledge Graph
inst:guest_jane_doe a hosp:Guest ;
  rdfs:label "Jane Doe" ;
  hosp:loyaltyTier "Gold"@en .

inst:Room_204 a hosp:Room ;
  rdfs:label "Room 204" ;
  hosp:roomNumber "204"^^xsd:string ;
  hosp:status "Occupied" .

inst:Door_Lock_204 a hosp:SmartLock ;
  rdfs:label "Door Lock 204" ;
  hosp:installedOnRoom inst:Room_204 ;
  hosp:online "true"^^xsd:boolean .

inst:MobileKey_441 a hosp:MobileKey ;
  rdfs:label "Mobile Key #441" ;
  hosp:unlocksDevice inst:Door_Lock_204 ;
  hosp:issuedTo inst:guest_jane_doe ;
  hosp:isActive true ;
  hosp:keyAgeHours 2 .

inst:Guest_VLAN_204 a hosp:GuestVLAN ;
  rdfs:label "Guest VLAN 204" ;
  hosp:vlanID 204 ;
  hosp:isolatedFrom inst:POS_VLAN, inst:BackOffice_VLAN .
`;

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), "ontology-ingest-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fsMod.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("Turtle ingest & JSON-IR export round-trip pipeline (TC-13)", () => {
  it("parses a 4-tier Turtle fixture, exports deterministic JSON IR, and yields bit-identical layout after round-trip", () => {
    expect(turtleLoader.format).toBe("turtle-ttl");

    const parsedTtl = parseTurtleSubset(HOSPITALITY_TTL_FIXTURE);
    expect(parsedTtl.ok).toBe(true);
    if (!parsedTtl.ok) {
      return;
    }

    const doc = parsedTtl.value;
    expect(validateSceneDocument(doc)).toEqual({ ok: true, issues: [] });

    const tiers = new Set<OntologyTier>(doc.nodes.map((n) => n.tier));
    expect(tiers).toEqual(new Set<OntologyTier>([1, 2, 3, 4]));

    const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
    expect(nodeById.get("bfo:Continuant")?.graphId).toBe("bfo-core");
    expect(nodeById.get("bfo:Continuant")?.label).toBe("Continuant");
    expect(nodeById.get("cco:Person")?.graphId).toBe("cco-bridge");
    expect(nodeById.get("hosp:Room")?.graphId).toBe("hosp-domain");
    expect(nodeById.get("hosp:SmartLock")?.graphId).toBe("iot-sec-domain");
    expect(nodeById.get("shacl:HospitalityRules")?.graphId).toBe("iot-sec-domain");
    expect(nodeById.get("shacl:HospitalityRules")?.kind).toBe("shape");
    expect(nodeById.get("shacl:HospitalityRules")?.properties?.["hosp:rejectHttpCode"]).toBe(422);

    const doorLock = nodeById.get("inst:Door_Lock_204");
    expect(doorLock?.tier).toBe(4);
    expect(doorLock?.graphId).toBe("instance-kg");
    expect(doorLock?.properties?.["hosp:online"]).toBe(true);

    const mobileKey = nodeById.get("inst:MobileKey_441");
    expect(mobileKey?.properties?.["hosp:isActive"]).toBe(true);
    expect(mobileKey?.properties?.["hosp:keyAgeHours"]).toBe(2);

    // Comma object list creates edges to both synthesized/declared VLAN targets
    expect(
      doc.edges.some(
        (e) =>
          e.source === "inst:Guest_VLAN_204" &&
          e.predicate === "hosp:isolatedFrom" &&
          e.target === "inst:POS_VLAN",
      ),
    ).toBe(true);
    expect(
      doc.edges.some(
        (e) =>
          e.source === "inst:Guest_VLAN_204" &&
          e.predicate === "hosp:isolatedFrom" &&
          e.target === "inst:BackOffice_VLAN",
      ),
    ).toBe(true);

    const serialized = serializeSceneDocument(doc);
    expect(serialized.endsWith("\n")).toBe(true);
    expect(serializeSceneDocument(doc)).toBe(serialized);

    // Write to an isolated os.tmpdir() path (never polluting output/)
    const workDir = createTempDir();
    const outPath = pathMod.join(workDir, "hospitality-roundtrip.json");
    fsMod.writeFileSync(outPath, serialized, "utf8");

    const diskPayload = fsMod.readFileSync(outPath, "utf8");
    const reparsed = parseJsonIr(diskPayload);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) {
      return;
    }

    expect(validateSceneDocument(reparsed.value)).toEqual({ ok: true, issues: [] });
    expect(reparsed.value).toEqual(doc);

    const layoutBefore = computeSceneLayout(doc, { orientation: "tier4-crown", seed: 42 });
    const layoutAfter = computeSceneLayout(reparsed.value, { orientation: "tier4-crown", seed: 42 });
    expect(layoutAfter).toEqual(layoutBefore);

    const pureRoundTrip = roundTripSceneDocument(doc);
    expect(pureRoundTrip.ok).toBe(true);
    if (pureRoundTrip.ok) {
      expect(pureRoundTrip.value).toEqual(doc);
    }
  });

  it("supports CLI export from .ttl input and --sample into temp output files", async () => {
    const workDir = createTempDir();
    const ttlIn = pathMod.join(workDir, "input.ttl");
    const ttlOut = pathMod.join(workDir, "out-from-ttl.json");
    const sampleOut = pathMod.join(workDir, "out-from-sample.json");

    fsMod.writeFileSync(ttlIn, HOSPITALITY_TTL_FIXTURE, "utf8");

    const ttlExit = await runExportCli([ttlIn, ttlOut]);
    expect(ttlExit).toBe(0);
    const parsedFromTtlOut = parseJsonIr(fsMod.readFileSync(ttlOut, "utf8"));
    expect(parsedFromTtlOut.ok).toBe(true);

    const sampleExit = await runExportCli(["--sample", sampleOut]);
    expect(sampleExit).toBe(0);
    const parsedSampleOut = parseJsonIr(fsMod.readFileSync(sampleOut, "utf8"));
    expect(parsedSampleOut.ok).toBe(true);
    if (parsedSampleOut.ok) {
      const sample = buildHospitalitySampleDocument();
      expect(computeSceneLayout(parsedSampleOut.value, { seed: 42 })).toEqual(
        computeSceneLayout(sample, { seed: 42 }),
      );
    }
  });

  it("rejects empty, malformed, and unterminated Turtle payloads cleanly", () => {
    const emptyRes = parseTurtleSubset("   # comment only\n  ");
    expect(emptyRes.ok).toBe(false);

    const unterminatedStmt = parseTurtleSubset(
      `@prefix hosp: <https://example.org/hosp/> .
       hosp:Room a hosp:Class`,
    );
    expect(unterminatedStmt.ok).toBe(false);

    const unterminatedLiteral = parseTurtleSubset(
      `@prefix hosp: <https://example.org/hosp/> .
       @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
       hosp:Room rdfs:label "Room .`,
    );
    expect(unterminatedLiteral.ok).toBe(false);

    const unknownPrefix = parseTurtleSubset(
      `@prefix hosp: <https://example.org/hosp/> .
       hosp:Room unknown:rel hosp:Guest .`,
    );
    expect(unknownPrefix.ok).toBe(false);

    const danglingComma = parseTurtleSubset(
      `@prefix hosp: <https://example.org/hosp/> .
       hosp:Room hosp:adjoinsRoom , .`,
    );
    expect(danglingComma.ok).toBe(false);
  });

  it("enforces maxPayloadBytes, maxNodes, and maxEdges bounds on Turtle input", () => {
    const payloadBytes = new TextEncoder().encode(HOSPITALITY_TTL_FIXTURE).length;
    const tooBig = parseTurtleSubset(HOSPITALITY_TTL_FIXTURE, {
      maxPayloadBytes: payloadBytes - 1,
    });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) {
      expect(tooBig.error.toLowerCase()).toContain("bytes");
    }

    const tooManyNodes = parseTurtleSubset(HOSPITALITY_TTL_FIXTURE, { maxNodes: 3 });
    expect(tooManyNodes.ok).toBe(false);
    if (!tooManyNodes.ok) {
      expect(tooManyNodes.issues.map((i) => i.code)).toContain("NODE_LIMIT_EXCEEDED");
    }

    const tooManyEdges = parseTurtleSubset(HOSPITALITY_TTL_FIXTURE, { maxEdges: 2 });
    expect(tooManyEdges.ok).toBe(false);
    if (!tooManyEdges.ok) {
      expect(tooManyEdges.issues.map((i) => i.code)).toContain("EDGE_LIMIT_EXCEEDED");
    }
  });

  it("preserves hospitality stack node count, tiers, and graphIds across opt-in OGV Turtle dump and load", () => {
    const stack = buildDefaultOntologyStack();
    const origDoc = composeStack(stack).document;
    const ttlWithOgv = dumpStack(stack, "turtle", { includeOgvMetadata: true });
    expect(ttlWithOgv).toContain("@prefix ogv:");

    const reloaded = loadStackFromString(ttlWithOgv);
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;

    const roundTrippedDoc = composeStack(reloaded.value).document;
    expect(roundTrippedDoc.nodes.length).toBe(origDoc.nodes.length);
    expect(new Set(roundTrippedDoc.nodes.map((n) => n.tier))).toEqual(
      new Set(origDoc.nodes.map((n) => n.tier)),
    );
    expect(new Set(roundTrippedDoc.graphs.map((g) => g.id))).toEqual(
      new Set(origDoc.graphs.map((g) => g.id)),
    );
  });

  it("supports CLI --sample-stack, stack-bundle input round-trips (including manualOffsets), and --format outputs", async () => {
    const workDir = createTempDir();
    const stackOut = pathMod.join(workDir, "sample-stack.json");
    const stackExit = await runExportCli(["--sample-stack", stackOut]);
    expect(stackExit).toBe(0);

    const loadedBundle = loadStackFromString(fsMod.readFileSync(stackOut, "utf8"));
    expect(loadedBundle.ok).toBe(true);
    if (!loadedBundle.ok) return;

    const stackWithOffsets = {
      ...loadedBundle.value,
      manualOffsets: {
        "inst:Room_204": { dx: 12.5, dz: -8.25 },
      },
    };
    const bundleWithOffsetsPath = pathMod.join(workDir, "bundle-with-offsets.json");
    fsMod.writeFileSync(bundleWithOffsetsPath, dumpStack(stackWithOffsets, "stack-json"), "utf8");

    const reExportedStackPath = pathMod.join(workDir, "reexported-stack.json");
    const sceneIrOutPath = pathMod.join(workDir, "from-bundle-scene.json");
    const turtleOutPath = pathMod.join(workDir, "from-bundle.ttl");
    const summaryOutPath = pathMod.join(workDir, "from-bundle-summary.txt");

    expect(
      await runExportCli([
        bundleWithOffsetsPath,
        reExportedStackPath,
        "--format",
        "stack-json",
      ]),
    ).toBe(0);
    const reloadedWithOffsets = loadStackFromString(
      fsMod.readFileSync(reExportedStackPath, "utf8"),
    );
    expect(reloadedWithOffsets.ok).toBe(true);
    if (reloadedWithOffsets.ok) {
      expect(reloadedWithOffsets.value.manualOffsets).toEqual({
        "inst:Room_204": { dx: 12.5, dz: -8.25 },
      });
    }

    expect(await runExportCli([bundleWithOffsetsPath, "--output", sceneIrOutPath])).toBe(0);
    const sceneIrParsed = parseJsonIr(fsMod.readFileSync(sceneIrOutPath, "utf8"));
    expect(sceneIrParsed.ok).toBe(true);
    if (sceneIrParsed.ok) {
      expect(sceneIrParsed.value.nodes.length).toBe(
        composeStack(stackWithOffsets).document.nodes.length,
      );
    }

    expect(
      await runExportCli([
        bundleWithOffsetsPath,
        turtleOutPath,
        "--format",
        "turtle",
        "--include-ogv-metadata",
      ]),
    ).toBe(0);
    const turtlePayload = fsMod.readFileSync(turtleOutPath, "utf8");
    expect(turtlePayload).toContain("@prefix ogv:");
    expect(loadStackFromString(turtlePayload).ok).toBe(true);

    expect(
      await runExportCli([bundleWithOffsetsPath, summaryOutPath, "--format", "summary"]),
    ).toBe(0);
    expect(fsMod.readFileSync(summaryOutPath, "utf8")).toContain("Tier 1 - BFO / Foundation");

    expect(await runExportCli(["--sample", "--format", "invalid-format"])).toBe(2);
    expect(await runExportCli(["--unknown-flag"])).toBe(2);
  });
});
