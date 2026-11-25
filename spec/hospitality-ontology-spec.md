# Project Specification: Four-Tier Hospitality, IT & Security Knowledge Graph

## 1. Objective & Architecture Overview
Build a semantic backend and event-driven knowledge graph system for hospitality operations, smart building automation (IoT), and enterprise cybersecurity. The system strictly separates conceptual rules from live operational data using a **four-tier ontological architecture**:

1. **Tier 1 — Upper Foundation (BFO):** Basic Formal Ontology (ISO/IEC 21838-2) separating physical things (`Continuants`) from temporal events (`Occurrents`) and digital artifacts (`Generically Dependent Continuants`).
2. **Tier 2 — Middle Tier (CCO):** Common Core Ontologies providing cross-enterprise definitions for `Agents`, `Roles`, `Facilities`, `Artifacts`, `TimeIntervals`, `ITInfrastructure`, and `SecurityPolicies`.
3. **Tier 3 — Domain Ontology (Hospitality Tech & Security):** Custom OWL 2 DL ontology (`hosp-sec.ttl`) extending Tier 2 to model hotel rooms, reservations, IoT hardware, access control, network segmentation, and data retention rules.
4. **Tier 4 — Instance Knowledge Graph (Live Data):** RDF/SPARQL triplestore holding real-time operational data, validated via SHACL shapes, and driven by an event-processing service.

---

## 2. Tech Stack & Directory Structure
* **Ontology & Validation:** OWL 2 (Turtle `.ttl`), SHACL (`.shacl.ttl`), SPARQL 1.1
* **Triplestore / Graph DB:** Apache Jena Fuseki or GraphDB (containerized via Docker)
* **Event & Automation Engine:** Python 3.11+ (`rdflib`, `pyshacl`, `SPARQLWrapper`, `FastAPI`)
* **Message Broker (Simulated PMS/IoT Events):** Redis Streams or local async event queue

```text
/hospitality-ontology-graph
├── docker-compose.yml              # Triplestore + FastAPI service
├── ontologies/
│   ├── 01_bfo_core.ttl             # BFO upper-level subset
│   ├── 02_cco_bridge.ttl           # CCO enterprise, IT & security classes
│   └── 03_hospitality_sec.ttl      # Domain classes, object properties & OWL axioms
├── shapes/
│   └── hospitality_rules.shacl.ttl # SHACL constraints for runtime validation
├── data/
│   └── seed_hotel.ttl              # Initial hotel topology (Rooms, Locks, VLANs, HVAC)
├── src/
│   ├── main.py                     # FastAPI webhooks for PMS, IoT, and Access Control
│   ├── graph_client.py             # SPARQL query/update wrapper + SHACL gatekeeper
│   └── rule_engine.py              # Event-driven side-effect triggers
└── tests/
    └── test_checkin_workflow.py    # End-to-end integration tests