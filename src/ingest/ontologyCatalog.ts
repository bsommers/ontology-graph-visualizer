import type { OntologyEdge } from "../model/ontologyGraph";
import {
  extractStackFromDocument,
  type OntologyLayerModule,
  type OntologyStackState,
} from "../model/stackComposer";
import { buildHospitalitySampleDocument } from "./hospitalitySample";
import {
  buildSaasDevOpsStack,
  createBfo2020FoundationModule,
  createSaasDevOpsTier2Modules,
  createSaasDevOpsTier3Modules,
} from "./saasDevOpsStack";

export interface CatalogModuleEntry {
  readonly module: OntologyLayerModule;
  readonly bridgeLinks: readonly OntologyEdge[];
}

export interface StackPresetEntry {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly buildStack: () => OntologyStackState;
}

/** Builds the repository's default 4-tier stack (BFO + CCO + Hospitality/IoT-Security + 3 KGs). */
export function buildDefaultOntologyStack(): OntologyStackState {
  return extractStackFromDocument(buildHospitalitySampleDocument());
}

const saasStackRef = buildSaasDevOpsStack();

function linksForModule(
  module: OntologyLayerModule,
  allCrossLinks: readonly OntologyEdge[],
): readonly OntologyEdge[] {
  const nodeIds = new Set(module.nodes.map((n) => n.id));
  return allCrossLinks.filter((edge) => nodeIds.has(edge.source));
}

export const ONTOLOGY_STACK_PRESETS: readonly StackPresetEntry[] = [
  {
    id: "hospitality-4tier",
    label: "Hospitality, IoT & Security",
    description:
      "Default 4-tier stack (BFO, CCO, Hospitality/IoT-Security, hotel & VLAN KGs).",
    buildStack: buildDefaultOntologyStack,
  },
  {
    id: "saas-cloud-devsecops-4tier",
    label: "SaaS Cloud, DevSecOps & AI (BFO 2020)",
    description:
      "BFO 2020 + CCO 2.0/IAO/SWO/PROV-O/UCO/D3FEND + Cloud/CI-CD/SecScan/Ops/SOC/SaaS + VPC/K8s/Istio/Envoy/MCP/LiteLLM KGs.",
    buildStack: buildSaasDevOpsStack,
  },
];

export const TIER1_FOUNDATION_CATALOG: readonly CatalogModuleEntry[] = [
  {
    module: buildDefaultOntologyStack().tier1Foundation,
    bridgeLinks: [],
  },
  {
    module: {
      id: "dolce-lite",
      name: "DOLCE-Lite Upper Foundation",
      tier: 1,
      description:
        "Descriptive Ontology for Linguistic and Cognitive Engineering (DOLCE) upper foundation alternative to BFO.",
      graphs: [
        {
          id: "dolce-lite",
          label: "DOLCE-Lite Upper Foundation",
          tier: 1,
          domain: "foundation",
          colorToken: "tier-1",
          description:
            "Endurant / Perdurant / Quality / Abstract upper-level foundation.",
        },
      ],
      nodes: [
        {
          id: "dolce:Particular",
          label: "Particular",
          tier: 1,
          graphId: "dolce-lite",
          kind: "class",
          description: "Top-level DOLCE entity class.",
          properties: { standard: "DOLCE-Lite" },
        },
        {
          id: "dolce:Endurant",
          label: "Endurant",
          tier: 1,
          graphId: "dolce-lite",
          kind: "class",
          description: "Wholly present entities across time (physical and non-physical).",
          properties: { counterpart: "bfo:Continuant" },
        },
        {
          id: "dolce:PhysicalObject",
          label: "PhysicalObject",
          tier: 1,
          graphId: "dolce-lite",
          kind: "class",
          description: "Tangible physical object in space-time.",
          properties: { counterpart: "bfo:MaterialEntity" },
        },
        {
          id: "dolce:Perdurant",
          label: "Perdurant",
          tier: 1,
          graphId: "dolce-lite",
          kind: "class",
          description: "Events and processes unfolding over temporal intervals.",
          properties: { counterpart: "bfo:Process" },
        },
        {
          id: "dolce:Quality",
          label: "Quality",
          tier: 1,
          graphId: "dolce-lite",
          kind: "class",
          description: "Inherent measurable or categorical property.",
          properties: { counterpart: "bfo:Role" },
        },
      ],
      edges: [
        {
          id: "dolce_e1",
          source: "dolce:Endurant",
          target: "dolce:Particular",
          predicate: "rdfs:subClassOf",
          directed: true,
        },
        {
          id: "dolce_e2",
          source: "dolce:PhysicalObject",
          target: "dolce:Endurant",
          predicate: "rdfs:subClassOf",
          directed: true,
        },
        {
          id: "dolce_e3",
          source: "dolce:Perdurant",
          target: "dolce:Particular",
          predicate: "rdfs:subClassOf",
          directed: true,
        },
        {
          id: "dolce_e4",
          source: "dolce:Quality",
          target: "dolce:Particular",
          predicate: "rdfs:subClassOf",
          directed: true,
        },
      ],
    },
    bridgeLinks: [
      {
        id: "dolce_bridge_facility",
        source: "cco:Facility",
        target: "dolce:PhysicalObject",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "dolce_bridge_person",
        source: "cco:Person",
        target: "dolce:PhysicalObject",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "dolce_bridge_artifact",
        source: "cco:Artifact",
        target: "dolce:PhysicalObject",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  },
  {
    module: createBfo2020FoundationModule(),
    bridgeLinks: [],
  },
];

export const TIER2_MIDDLE_CATALOG: readonly CatalogModuleEntry[] = [
  ...buildDefaultOntologyStack().tier2Middle.map((module) => ({
    module,
    bridgeLinks: [],
  })),
  {
    module: {
      id: "provo-middle",
      name: "PROV-O Provenance Middle Tier",
      tier: 2,
      description:
        "W3C PROV-O cross-domain provenance model for entities, activities, and responsible agents.",
      graphs: [
        {
          id: "provo-middle",
          label: "PROV-O Provenance Middle Tier",
          tier: 2,
          domain: "provenance",
          colorToken: "tier-2",
          description: "Cross-enterprise lineage, activity, and attribution bridge.",
        },
      ],
      nodes: [
        {
          id: "prov:Entity",
          label: "PROV Entity",
          tier: 2,
          graphId: "provo-middle",
          kind: "class",
          description: "Physical, digital, or conceptual thing with fixed aspects.",
          properties: { namespace: "http://www.w3.org/ns/prov#" },
        },
        {
          id: "prov:Activity",
          label: "PROV Activity",
          tier: 2,
          graphId: "provo-middle",
          kind: "class",
          description: "Process occurring over a period of time acting upon entities.",
          properties: { namespace: "http://www.w3.org/ns/prov#" },
        },
        {
          id: "prov:Agent",
          label: "PROV Agent",
          tier: 2,
          graphId: "provo-middle",
          kind: "class",
          description: "Entity bearing responsibility for an activity taking place.",
          properties: { namespace: "http://www.w3.org/ns/prov#" },
        },
      ],
      edges: [
        {
          id: "prov_e1",
          source: "prov:Activity",
          target: "prov:Entity",
          predicate: "prov:used",
          directed: true,
        },
        {
          id: "prov_e2",
          source: "prov:Activity",
          target: "prov:Agent",
          predicate: "prov:wasAssociatedWith",
          directed: true,
        },
      ],
    },
    bridgeLinks: [
      {
        id: "prov_bfo_entity",
        source: "prov:Entity",
        target: "bfo:Continuant",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "prov_bfo_activity",
        source: "prov:Activity",
        target: "bfo:Process",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "prov_bfo_agent",
        source: "prov:Agent",
        target: "bfo:MaterialEntity",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  },
  {
    module: {
      id: "sosa-middle",
      name: "SOSA Sensing & Actuation Middle Tier",
      tier: 2,
      description:
        "W3C SOSA/SSN cross-domain telemetry bridge for sensors, actuators, and observations.",
      graphs: [
        {
          id: "sosa-middle",
          label: "SOSA Sensing & Actuation Middle Tier",
          tier: 2,
          domain: "telemetry",
          colorToken: "tier-2",
          description: "Sensor, Actuator, and Observation middle-tier vocabulary.",
        },
      ],
      nodes: [
        {
          id: "sosa:Sensor",
          label: "SOSA Sensor",
          tier: 2,
          graphId: "sosa-middle",
          kind: "class",
          description: "Device or agent implementing a sensing procedure.",
          properties: { namespace: "http://www.w3.org/ns/sosa/" },
        },
        {
          id: "sosa:Actuator",
          label: "SOSA Actuator",
          tier: 2,
          graphId: "sosa-middle",
          kind: "class",
          description: "Device that changes the state of a physical feature of interest.",
          properties: { namespace: "http://www.w3.org/ns/sosa/" },
        },
        {
          id: "sosa:Observation",
          label: "SOSA Observation",
          tier: 2,
          graphId: "sosa-middle",
          kind: "class",
          description: "Act of carrying out an observation procedure to estimate a property.",
          properties: { namespace: "http://www.w3.org/ns/sosa/" },
        },
      ],
      edges: [
        {
          id: "sosa_e1",
          source: "sosa:Observation",
          target: "sosa:Sensor",
          predicate: "sosa:madeBySensor",
          directed: true,
        },
      ],
    },
    bridgeLinks: [
      {
        id: "sosa_bfo_sensor",
        source: "sosa:Sensor",
        target: "bfo:MaterialEntity",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "sosa_bfo_actuator",
        source: "sosa:Actuator",
        target: "bfo:MaterialEntity",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "sosa_bfo_obs",
        source: "sosa:Observation",
        target: "bfo:Process",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  },
  ...createSaasDevOpsTier2Modules().map((module) => ({
    module,
    bridgeLinks: linksForModule(module, saasStackRef.crossLayerLinks),
  })),
];

export const TIER3_DOMAIN_CATALOG: readonly CatalogModuleEntry[] = [
  ...buildDefaultOntologyStack().tier3Domains.map((module) => ({
    module,
    bridgeLinks: [],
  })),
  {
    module: {
      id: "healthcare-domain",
      name: "Healthcare Clinical Domain",
      tier: 3,
      description:
        "Clinical patient, ward, encounter, and medical device ontology extending CCO/BFO.",
      graphs: [
        {
          id: "healthcare-domain",
          label: "Healthcare Clinical Domain",
          tier: 3,
          domain: "healthcare",
          colorToken: "tier-3",
          description: "Hospital ward, patient, encounter, and clinical telemetry rules.",
        },
      ],
      nodes: [
        {
          id: "med:Patient",
          label: "Patient",
          tier: 3,
          graphId: "healthcare-domain",
          kind: "class",
          description: "Person receiving clinical care.",
          properties: { domain: "healthcare" },
        },
        {
          id: "med:ClinicalWard",
          label: "Clinical Ward",
          tier: 3,
          graphId: "healthcare-domain",
          kind: "class",
          description: "Clinical facility unit housing patients and monitoring devices.",
          properties: { domain: "healthcare" },
        },
        {
          id: "med:PatientMonitor",
          label: "Patient Monitor",
          tier: 3,
          graphId: "healthcare-domain",
          kind: "class",
          description: "Networked medical telemetry monitor.",
          properties: { domain: "healthcare" },
        },
        {
          id: "med:AdmissionEvent",
          label: "Admission Event",
          tier: 3,
          graphId: "healthcare-domain",
          kind: "class",
          description: "Process admitting a patient into a clinical ward.",
          properties: { domain: "healthcare" },
        },
      ],
      edges: [
        {
          id: "med_e1",
          source: "med:AdmissionEvent",
          target: "med:Patient",
          predicate: "med:admitsPatient",
          directed: true,
        },
        {
          id: "med_e2",
          source: "med:AdmissionEvent",
          target: "med:ClinicalWard",
          predicate: "med:assignsWard",
          directed: true,
        },
      ],
    },
    bridgeLinks: [
      {
        id: "med_cco_patient",
        source: "med:Patient",
        target: "cco:Person",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "med_cco_ward",
        source: "med:ClinicalWard",
        target: "cco:Facility",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "med_cco_monitor",
        source: "med:PatientMonitor",
        target: "cco:IoTDevice",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "med_bfo_adm",
        source: "med:AdmissionEvent",
        target: "bfo:Process",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  },
  {
    module: {
      id: "supply-chain-domain",
      name: "Supply Chain & Logistics Domain",
      tier: 3,
      description:
        "Warehouse, shipment, inventory lot, and carrier ontology extending CCO/BFO.",
      graphs: [
        {
          id: "supply-chain-domain",
          label: "Supply Chain & Logistics Domain",
          tier: 3,
          domain: "supply-chain",
          colorToken: "tier-3",
          description: "Facility hubs, tracked shipments, and custody events.",
        },
      ],
      nodes: [
        {
          id: "scm:Warehouse",
          label: "Warehouse",
          tier: 3,
          graphId: "supply-chain-domain",
          kind: "class",
          description: "Logistics storage and fulfillment facility.",
          properties: { domain: "supply-chain" },
        },
        {
          id: "scm:Shipment",
          label: "Shipment",
          tier: 3,
          graphId: "supply-chain-domain",
          kind: "class",
          description: "Tracked freight consignment moving between facilities.",
          properties: { domain: "supply-chain" },
        },
        {
          id: "scm:CustodyTransfer",
          label: "Custody Transfer",
          tier: 3,
          graphId: "supply-chain-domain",
          kind: "class",
          description: "Process transferring physical custody of goods.",
          properties: { domain: "supply-chain" },
        },
      ],
      edges: [
        {
          id: "scm_e1",
          source: "scm:CustodyTransfer",
          target: "scm:Shipment",
          predicate: "scm:transfersShipment",
          directed: true,
        },
        {
          id: "scm_e2",
          source: "scm:Shipment",
          target: "scm:Warehouse",
          predicate: "scm:dispatchedFrom",
          directed: true,
        },
      ],
    },
    bridgeLinks: [
      {
        id: "scm_cco_warehouse",
        source: "scm:Warehouse",
        target: "cco:Facility",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "scm_cco_shipment",
        source: "scm:Shipment",
        target: "cco:Artifact",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
      {
        id: "scm_bfo_transfer",
        source: "scm:CustodyTransfer",
        target: "bfo:Process",
        predicate: "rdfs:subClassOf",
        directed: true,
      },
    ],
  },
  ...createSaasDevOpsTier3Modules().map((module) => ({
    module,
    bridgeLinks: linksForModule(module, saasStackRef.crossLayerLinks),
  })),
];
