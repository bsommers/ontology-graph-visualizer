# Raw Inputs

Read-only source ontologies, schemas, and datasets (`.ttl`, `.owl`, `.shacl.ttl`, `.jsonld`, normalized `.json`) ingested by the visualizer.

## Rules

- **Never commit large datasets or cloned upstream repositories.** Everything in `raw_inputs/` is gitignored except this `README.md`.
- Record upstream provenance (source URL + pinned commit hash or version tag) here or in a small provenance note whenever adding datasets.

## Initial Dataset Source

- **Hospitality, IT & Security 4-Tier Ontology:** Derived from [spec/hospitality-ontology-spec.md](../spec/hospitality-ontology-spec.md) and [spec/hospitality-ontology-build-spec.md](../spec/hospitality-ontology-build-spec.md).
  - Tier 1: Basic Formal Ontology (BFO, ISO/IEC 21838-2)
  - Tier 2: Common Core Ontologies (CCO) enterprise, IT & security bridge
  - Tier 3: Hospitality Tech & Security domain ontology (`hosp-sec`)
  - Tier 4: Live instance knowledge graphs (hotel operations, smart building IoT, network segmentation)
