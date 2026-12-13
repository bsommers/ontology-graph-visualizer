import type {
  NodeKind,
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  SubgraphDescriptor,
} from "../model/ontologyGraph";
import {
  composeStack,
  type OntologyLayerModule,
  type OntologyStackState,
} from "../model/stackComposer";

const NS_MAP: Readonly<Record<string, string>> = {
  bfo: "http://purl.obolibrary.org/obo/",
  cco: "https://www.commoncoreontologies.org/",
  iao: "http://purl.obolibrary.org/obo/",
  swo: "http://www.ebi.ac.uk/swo/",
  prov: "http://www.w3.org/ns/prov#",
  uco: "https://ontology.unifiedcyberontology.org/uco/core/",
  d3f: "http://d3fend.mitre.org/ontologies/d3fend.owl#",
  cloud: "https://ontology.devplatform.io/cloud#",
  cicd: "https://ontology.devplatform.io/cicd#",
  sec: "https://ontology.devplatform.io/secscan#",
  ops: "https://ontology.devplatform.io/ops#",
  soc: "https://ontology.devplatform.io/soc#",
  saas: "https://ontology.devplatform.io/saas#",
  shacl: "https://ontology.devplatform.io/shacl#",
  inst: "https://prod.devplatform.io/kg/",
};

function makeUri(id: string): string {
  const idx = id.indexOf(":");
  if (idx <= 0) {
    return `https://ontology.devplatform.io/${id}`;
  }
  const prefix = id.slice(0, idx);
  const local = id.slice(idx + 1);
  const base = NS_MAP[prefix] ?? `https://ontology.devplatform.io/${prefix}#`;
  return `${base}${local}`;
}

interface NodeSeed {
  readonly id: string;
  readonly label: string;
  readonly kind: NodeKind;
  readonly description: string;
  readonly properties?: OntologyNode["properties"];
  readonly constraints?: readonly string[];
}

function makeNodes(
  tier: OntologyTier,
  graphId: string,
  seeds: readonly NodeSeed[],
): OntologyNode[] {
  return seeds.map((s) => ({
    id: s.id,
    uri: makeUri(s.id),
    label: s.label,
    tier,
    graphId,
    kind: s.kind,
    description: s.description,
    ...(s.properties ? { properties: s.properties } : {}),
    ...(s.constraints ? { constraints: s.constraints } : {}),
  }));
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  predicate: string,
  label?: string,
  metadata?: OntologyEdge["metadata"],
): OntologyEdge {
  const fallbackLabel = predicate.includes(":")
    ? predicate.slice(predicate.indexOf(":") + 1)
    : predicate;
  return {
    id,
    source,
    target,
    predicate,
    label: label ?? fallbackLabel,
    directed: true,
    ...(metadata ? { metadata } : {}),
  };
}

/** Tier 1: Basic Formal Ontology (BFO 2020, ISO/IEC 21838-2). */
export function createBfo2020FoundationModule(): OntologyLayerModule {
  const graphId = "bfo-2020";
  const graph: SubgraphDescriptor = {
    id: graphId,
    label: "BFO 2020 Upper Ontology (ISO/IEC 21838-2)",
    tier: 1,
    domain: "foundation",
    colorToken: "tier-1",
    description:
      "Basic Formal Ontology 2020 top-level categories separating Continuants and Occurrents with canonical OBO PURLs.",
  };

  const nodes = makeNodes(1, graphId, [
    {
      id: "bfo:BFO_0000001",
      label: "entity",
      kind: "class",
      description: "Anything that exists, has existed, or will exist (BFO 2020 root).",
      properties: { standard: "ISO/IEC 21838-2", bfoVersion: "2020" },
    },
    {
      id: "bfo:BFO_0000002",
      label: "continuant",
      kind: "class",
      description: "Entity that persists, endures, or continues to exist through time.",
    },
    {
      id: "bfo:BFO_0000003",
      label: "occurrent",
      kind: "class",
      description: "Entity that unfolds itself in time, or is a boundary or temporal region.",
    },
    {
      id: "bfo:BFO_0000004",
      label: "independent continuant",
      kind: "class",
      description: "Continuant whose identity does not depend on any other entity.",
    },
    {
      id: "bfo:BFO_0000040",
      label: "material entity",
      kind: "class",
      description: "Spatially extended independent continuant with some matter as part.",
    },
    {
      id: "bfo:BFO_0000030",
      label: "object",
      kind: "class",
      description: "Material entity manifesting maximal causal unity.",
    },
    {
      id: "bfo:BFO_0000027",
      label: "object aggregate",
      kind: "class",
      description: "Material entity consisting exactly of a plurality of objects as member parts.",
    },
    {
      id: "bfo:BFO_0000029",
      label: "site",
      kind: "class",
      description: "Three-dimensional immaterial entity bounded by material entities (e.g., region/zone).",
    },
    {
      id: "bfo:BFO_0000020",
      label: "specifically dependent continuant",
      kind: "class",
      description: "Continuant that depends on one or more specific independent continuant bearers.",
    },
    {
      id: "bfo:BFO_0000017",
      label: "realizable entity",
      kind: "class",
      description: "Specifically dependent continuant realized in associated processes.",
    },
    {
      id: "bfo:BFO_0000023",
      label: "role",
      kind: "class",
      description: "Externally grounded realizable entity conferred by institutional or operational context.",
    },
    {
      id: "bfo:BFO_0000034",
      label: "function",
      kind: "class",
      description: "Realizable entity rooted in design or intentional specification of its bearer.",
    },
    {
      id: "bfo:BFO_0000016",
      label: "disposition",
      kind: "class",
      description: "Internally grounded realizable entity triggered under specific conditions.",
    },
    {
      id: "bfo:BFO_0000019",
      label: "quality",
      kind: "class",
      description: "Specifically dependent continuant exhibited whenever its bearer exists.",
    },
    {
      id: "bfo:BFO_0000031",
      label: "generically dependent continuant",
      kind: "class",
      description: "Continuant copyable across independent continuant bearers (digital/information artifacts).",
    },
    {
      id: "bfo:BFO_0000015",
      label: "process",
      kind: "class",
      description: "Occurrent having temporal proper parts that depends on material entities over time.",
    },
    {
      id: "bfo:BFO_0000035",
      label: "process boundary",
      kind: "class",
      description: "Zero-dimensional temporal boundary of a process (start, state transition, completion).",
    },
    {
      id: "bfo:BFO_0000008",
      label: "temporal region",
      kind: "class",
      description: "Occurrent over which processes unfold or instants occur.",
    },
  ]);

  const edges: OntologyEdge[] = [
    makeEdge("bfo20_e01", "bfo:BFO_0000002", "bfo:BFO_0000001", "rdfs:subClassOf"),
    makeEdge("bfo20_e02", "bfo:BFO_0000003", "bfo:BFO_0000001", "rdfs:subClassOf"),
    makeEdge("bfo20_e03", "bfo:BFO_0000002", "bfo:BFO_0000003", "owl:disjointWith"),
    makeEdge("bfo20_e04", "bfo:BFO_0000004", "bfo:BFO_0000002", "rdfs:subClassOf"),
    makeEdge("bfo20_e05", "bfo:BFO_0000040", "bfo:BFO_0000004", "rdfs:subClassOf"),
    makeEdge("bfo20_e06", "bfo:BFO_0000030", "bfo:BFO_0000040", "rdfs:subClassOf"),
    makeEdge("bfo20_e07", "bfo:BFO_0000027", "bfo:BFO_0000040", "rdfs:subClassOf"),
    makeEdge("bfo20_e08", "bfo:BFO_0000029", "bfo:BFO_0000004", "rdfs:subClassOf"),
    makeEdge("bfo20_e09", "bfo:BFO_0000020", "bfo:BFO_0000002", "rdfs:subClassOf"),
    makeEdge("bfo20_e10", "bfo:BFO_0000017", "bfo:BFO_0000020", "rdfs:subClassOf"),
    makeEdge("bfo20_e11", "bfo:BFO_0000023", "bfo:BFO_0000017", "rdfs:subClassOf"),
    makeEdge("bfo20_e12", "bfo:BFO_0000034", "bfo:BFO_0000017", "rdfs:subClassOf"),
    makeEdge("bfo20_e13", "bfo:BFO_0000016", "bfo:BFO_0000017", "rdfs:subClassOf"),
    makeEdge("bfo20_e14", "bfo:BFO_0000019", "bfo:BFO_0000020", "rdfs:subClassOf"),
    makeEdge("bfo20_e15", "bfo:BFO_0000031", "bfo:BFO_0000002", "rdfs:subClassOf"),
    makeEdge("bfo20_e16", "bfo:BFO_0000015", "bfo:BFO_0000003", "rdfs:subClassOf"),
    makeEdge("bfo20_e17", "bfo:BFO_0000035", "bfo:BFO_0000003", "rdfs:subClassOf"),
    makeEdge("bfo20_e18", "bfo:BFO_0000008", "bfo:BFO_0000003", "rdfs:subClassOf"),
    makeEdge("bfo20_e19", "bfo:BFO_0000015", "bfo:BFO_0000017", "bfo:BFO_0000055", "realizes"),
    makeEdge("bfo20_e20", "bfo:BFO_0000004", "bfo:BFO_0000020", "bfo:BFO_0000196", "bearer of"),
  ];

  return {
    id: graphId,
    name: graph.label,
    tier: 1,
    description: graph.description,
    graphs: [graph],
    nodes,
    edges,
  };
}

/** Tier 2: CCO + IAO/SWO + PROV-O + UCO/D3FEND middle-tier modules for software engineering & security. */
export function createSaasDevOpsTier2Modules(): readonly OntologyLayerModule[] {
  const ccoModule: OntologyLayerModule = {
    id: "cco-software-bridge",
    name: "CCO 2.0 Software & Enterprise Bridge",
    tier: 2,
    description:
      "Common Core Ontologies (Artifact, Information Entity, Agent, and Event modules) grounded in BFO 2020.",
    graphs: [
      {
        id: "cco-software-bridge",
        label: "CCO 2.0 Software & Enterprise Bridge",
        tier: 2,
        domain: "middle-cco",
        colorToken: "tier-2",
        description: "CCO Artifacts, Agents, Information Content Entities, and Acts.",
      },
    ],
    nodes: makeNodes(2, "cco-software-bridge", [
      {
        id: "cco:Artifact",
        label: "Material Artifact",
        kind: "class",
        description: "Material entity designed and built by agents to realize an engineered function.",
        properties: { ccoModule: "ArtifactOntology" },
      },
      {
        id: "cco:Facility",
        label: "Facility",
        kind: "class",
        description: "Physical or hosted compute facility bearing infrastructure artifacts.",
        properties: { ccoModule: "FacilityOntology" },
      },
      {
        id: "cco:Agent",
        label: "Agent",
        kind: "class",
        description: "Entity capable of playing a causative role in planned or operational acts.",
        properties: { ccoModule: "AgentOntology" },
      },
      {
        id: "cco:Person",
        label: "Person",
        kind: "class",
        description: "Human individual (engineer, analyst, developer, responder).",
        properties: { ccoModule: "AgentOntology" },
      },
      {
        id: "cco:Organization",
        label: "Organization",
        kind: "class",
        description: "Coordinated group of persons (engineering team, SOC, SaaS tenant org).",
        properties: { ccoModule: "AgentOntology" },
      },
      {
        id: "cco:InformationContentEntity",
        label: "Information Content Entity",
        kind: "class",
        description: "Generically dependent continuant that is about some entity (configs, specs, logs).",
        properties: { ccoModule: "InformationEntityOntology" },
      },
      {
        id: "cco:DirectiveInformationContentEntity",
        label: "Directive ICE",
        kind: "class",
        description: "ICE prescribing rules, policies, schemas, or deployment manifests.",
        properties: { ccoModule: "InformationEntityOntology" },
      },
      {
        id: "cco:DescriptiveInformationContentEntity",
        label: "Descriptive ICE",
        kind: "class",
        description: "ICE reporting observed metrics, SBOMs, telemetry, or scan findings.",
        properties: { ccoModule: "InformationEntityOntology" },
      },
      {
        id: "cco:Act",
        label: "Act",
        kind: "class",
        description: "Process in which at least one agent plays a causative role.",
        properties: { ccoModule: "EventOntology" },
      },
      {
        id: "cco:ActOfCommunication",
        label: "Act of Communication",
        kind: "class",
        description: "Act transmitting directive or descriptive ICE across agents or gateways.",
        properties: { ccoModule: "EventOntology" },
      },
    ]),
    edges: [
      makeEdge("cco_sw_e1", "cco:Person", "cco:Agent", "rdfs:subClassOf"),
      makeEdge("cco_sw_e2", "cco:Organization", "cco:Agent", "rdfs:subClassOf"),
      makeEdge(
        "cco_sw_e3",
        "cco:DirectiveInformationContentEntity",
        "cco:InformationContentEntity",
        "rdfs:subClassOf",
      ),
      makeEdge(
        "cco_sw_e4",
        "cco:DescriptiveInformationContentEntity",
        "cco:InformationContentEntity",
        "rdfs:subClassOf",
      ),
      makeEdge("cco_sw_e5", "cco:ActOfCommunication", "cco:Act", "rdfs:subClassOf"),
      makeEdge("cco_sw_e6", "cco:Act", "cco:Agent", "cco:has_agent"),
      makeEdge(
        "cco_sw_e7",
        "cco:ActOfCommunication",
        "cco:InformationContentEntity",
        "cco:uses_information",
      ),
    ],
  };

  const iaoSwoModule: OntologyLayerModule = {
    id: "iao-swo-middle",
    name: "IAO & Software Ontology (SWO)",
    tier: 2,
    description:
      "Information Artifact Ontology (IAO) and Software Ontology (SWO) bridging plans, data items, software artifacts, licenses, and APIs.",
    graphs: [
      {
        id: "iao-swo-middle",
        label: "IAO & Software Ontology (SWO)",
        tier: 2,
        domain: "middle-software",
        colorToken: "tier-2",
        description: "BFO-aligned software, plan specification, data item, and interface models.",
      },
    ],
    nodes: makeNodes(2, "iao-swo-middle", [
      {
        id: "iao:IAO_0000030",
        label: "Information Content Entity (IAO)",
        kind: "class",
        description: "OBO/IAO base class for structured digital artifacts and symbols.",
        properties: { vocabulary: "IAO" },
      },
      {
        id: "iao:IAO_0000104",
        label: "Plan Specification",
        kind: "class",
        description: "Directive specification of action steps (CI pipelines, IaC, runbooks).",
        properties: { vocabulary: "IAO" },
      },
      {
        id: "iao:IAO_0000027",
        label: "Data Item",
        kind: "class",
        description: "Information content entity recording measurements, telemetry, or payloads.",
        properties: { vocabulary: "IAO" },
      },
      {
        id: "swo:SWO_0000001",
        label: "Software",
        kind: "class",
        description: "Executable computer program, service binary, container workload, or library.",
        properties: { vocabulary: "SWO" },
      },
      {
        id: "swo:SWO_0000002",
        label: "Software License",
        kind: "class",
        description: "Directive legal specification governing software usage and distribution.",
        properties: { vocabulary: "SWO" },
      },
      {
        id: "swo:SWO_1100075",
        label: "API & Protocol Specification",
        kind: "class",
        description: "Formal behavioral contract (OpenAPI, MCP JSON-RPC, gRPC, Envoy xDS).",
        properties: { vocabulary: "SWO" },
      },
      {
        id: "swo:SWO_0000147",
        label: "Software Release Version",
        kind: "class",
        description: "Immutable versioned software build artifact identifier (SemVer/SHA256).",
        properties: { vocabulary: "SWO" },
      },
    ]),
    edges: [
      makeEdge("iaoswo_e1", "iao:IAO_0000104", "iao:IAO_0000030", "rdfs:subClassOf"),
      makeEdge("iaoswo_e2", "iao:IAO_0000027", "iao:IAO_0000030", "rdfs:subClassOf"),
      makeEdge("iaoswo_e3", "swo:SWO_0000001", "iao:IAO_0000030", "rdfs:subClassOf"),
      makeEdge("iaoswo_e4", "swo:SWO_1100075", "iao:IAO_0000104", "rdfs:subClassOf"),
      makeEdge("iaoswo_e5", "swo:SWO_0000001", "swo:SWO_0000147", "swo:has_version"),
      makeEdge("iaoswo_e6", "swo:SWO_0000001", "swo:SWO_0000002", "swo:has_license"),
    ],
  };

  const provoSdlcModule: OntologyLayerModule = {
    id: "provo-sdlc-middle",
    name: "W3C PROV-O SDLC Provenance",
    tier: 2,
    description:
      "W3C PROV-O middle tier modeling build provenance, artifact derivation, and automated software agents.",
    graphs: [
      {
        id: "provo-sdlc-middle",
        label: "W3C PROV-O SDLC Provenance",
        tier: 2,
        domain: "middle-provenance",
        colorToken: "tier-2",
        description: "Entity, Activity, Agent, and SoftwareAgent lineage contracts.",
      },
    ],
    nodes: makeNodes(2, "provo-sdlc-middle", [
      {
        id: "prov:Entity",
        label: "PROV Entity",
        kind: "class",
        description: "Tracked artifact, commit, image, or configuration with provenance.",
        properties: { standard: "W3C PROV-O" },
      },
      {
        id: "prov:Activity",
        label: "PROV Activity",
        kind: "class",
        description: "Execution process transforming or validating entities over time.",
        properties: { standard: "W3C PROV-O" },
      },
      {
        id: "prov:Agent",
        label: "PROV Agent",
        kind: "class",
        description: "Entity bearing accountability for a build, deployment, or incident response.",
        properties: { standard: "W3C PROV-O" },
      },
      {
        id: "prov:SoftwareAgent",
        label: "PROV SoftwareAgent",
        kind: "class",
        description: "Running automation, CI runner, controller, or AI agent executing acts.",
        properties: { standard: "W3C PROV-O" },
      },
    ]),
    edges: [
      makeEdge("provsdlc_e1", "prov:SoftwareAgent", "prov:Agent", "rdfs:subClassOf"),
      makeEdge("provsdlc_e2", "prov:Activity", "prov:Entity", "prov:used"),
      makeEdge("provsdlc_e3", "prov:Entity", "prov:Activity", "prov:wasGeneratedBy"),
      makeEdge("provsdlc_e4", "prov:Activity", "prov:Agent", "prov:wasAssociatedWith"),
    ],
  };

  const ucoD3fendModule: OntologyLayerModule = {
    id: "uco-d3fend-middle",
    name: "UCO & MITRE D3FEND Cyber Bridge",
    tier: 2,
    description:
      "Unified Cyber Ontology (UCO) observables and MITRE D3FEND defensive techniques aligned to BFO/CCO.",
    graphs: [
      {
        id: "uco-d3fend-middle",
        label: "UCO & MITRE D3FEND Cyber Bridge",
        tier: 2,
        domain: "middle-cyber",
        colorToken: "tier-2",
        description: "Observables, digital artifacts, cyber actions, detections, and isolation controls.",
      },
    ],
    nodes: makeNodes(2, "uco-d3fend-middle", [
      {
        id: "uco:ObservableObject",
        label: "UCO ObservableObject",
        kind: "class",
        description: "Cyber artifact or telemetry item (IP, container digest, JWT, TLS cert).",
        properties: { standard: "UCO" },
      },
      {
        id: "uco:CyberAction",
        label: "UCO CyberAction",
        kind: "class",
        description: "Observed or executed cyber event across network, API, or host.",
        properties: { standard: "UCO" },
      },
      {
        id: "d3f:DigitalArtifact",
        label: "D3FEND DigitalArtifact",
        kind: "class",
        description: "Digital entity targeted by security telemetry or defensive controls.",
        properties: { standard: "MITRE D3FEND" },
      },
      {
        id: "d3f:DefensiveTechnique",
        label: "D3FEND DefensiveTechnique",
        kind: "class",
        description: "Countermeasure specification countering adversary tactics.",
        properties: { standard: "MITRE D3FEND" },
      },
      {
        id: "d3f:Detection",
        label: "D3FEND Detection",
        kind: "class",
        description: "Analytical process identifying anomalous behavior or IOCs.",
        properties: { standard: "MITRE D3FEND" },
      },
      {
        id: "d3f:Isolation",
        label: "D3FEND Isolation",
        kind: "class",
        description: "Network, workload, or credential isolation countermeasure.",
        properties: { standard: "MITRE D3FEND" },
      },
    ]),
    edges: [
      makeEdge("ucod3f_e1", "d3f:Isolation", "d3f:DefensiveTechnique", "rdfs:subClassOf"),
      makeEdge("ucod3f_e2", "d3f:Detection", "uco:ObservableObject", "d3f:analyzes"),
      makeEdge("ucod3f_e3", "d3f:Isolation", "d3f:DigitalArtifact", "d3f:isolates"),
    ],
  };

  return [ccoModule, iaoSwoModule, provoSdlcModule, ucoD3fendModule];
}

/** Tier 3: Cloud, CI/CD, Security Scanning, SRE Ops/On-Call, SOC/CIRT, and SaaS Developer Vertical domains. */
export function createSaasDevOpsTier3Modules(): readonly OntologyLayerModule[] {
  const cloudInfra: OntologyLayerModule = {
    id: "cloud-infra-domain",
    name: "Cloud Infrastructure & Service Mesh",
    tier: 3,
    description:
      "VPCs, subnets, Kubernetes clusters, Istio/Envoy proxies, API gateways, AI LiteLLM gateways, and MCP servers.",
    graphs: [
      {
        id: "cloud-infra-domain",
        label: "Cloud Infrastructure & Service Mesh",
        tier: 3,
        domain: "cloud-infra",
        colorToken: "tier-3",
        description: "Cloud networking, Kubernetes orchestration, Envoy/Istio mesh, and AI/MCP gateways.",
      },
    ],
    nodes: makeNodes(3, "cloud-infra-domain", [
      {
        id: "cloud:CloudRegion",
        label: "Cloud Region",
        kind: "class",
        description: "Geographically scoped cloud availability zone group.",
      },
      {
        id: "cloud:VirtualPrivateCloud",
        label: "Cloud VPC",
        kind: "class",
        description: "Software-defined isolated virtual IPv4/IPv6 network topology.",
      },
      {
        id: "cloud:Subnet",
        label: "Network Subnet",
        kind: "class",
        description: "CIDR-segmented public DMZ or private workload subnet within a VPC.",
      },
      {
        id: "cloud:SecurityGroup",
        label: "Security Group / NetPol",
        kind: "class",
        description: "Stateful L3/L4/L7 ingress and egress firewall policy.",
      },
      {
        id: "cloud:KubernetesCluster",
        label: "Kubernetes Cluster",
        kind: "class",
        description: "Managed container orchestration cluster spanning private subnets.",
      },
      {
        id: "cloud:Namespace",
        label: "K8s Namespace",
        kind: "class",
        description: "Logical tenancy and RBAC boundary inside a Kubernetes cluster.",
      },
      {
        id: "cloud:ServiceMesh",
        label: "Service Mesh (Istio)",
        kind: "class",
        description: "Control plane managing mutual TLS identity, traffic routing, and telemetry.",
      },
      {
        id: "cloud:EnvoyProxy",
        label: "Envoy Proxy",
        kind: "class",
        description: "L7 sidecar/edge proxy enforcing mTLS, circuit breaking, and xDS routing.",
      },
      {
        id: "cloud:APIGateway",
        label: "API Gateway",
        kind: "class",
        description: "North-south ingress gateway handling OIDC auth, rate limiting, and routing.",
      },
      {
        id: "cloud:AIGateway",
        label: "AI LiteLLM Gateway",
        kind: "class",
        description: "Unified LLM proxy routing foundation models with token budgets and guardrails.",
      },
      {
        id: "cloud:MCPServer",
        label: "MCP Server",
        kind: "class",
        description: "Model Context Protocol server exposing structured tools and resources to AI agents.",
      },
      {
        id: "cloud:MicroserviceWorkload",
        label: "Microservice Workload",
        kind: "class",
        description: "Containerized domain microservice deployed onto Kubernetes namespaces.",
      },
      {
        id: "shacl:ZeroTrustNetworkPolicy",
        label: "Zero-Trust Mesh SHACL Policy",
        kind: "shape",
        description: "SHACL policy requiring mTLS STRICT, private workload subnets, and explicit egress.",
        constraints: [
          "Istio PeerAuthentication must enforce mTLS STRICT",
          "AI and MCP workloads must reside in private subnets",
          "North-south traffic must traverse APIGateway + EnvoyProxy",
        ],
      },
    ]),
    edges: [
      makeEdge("cld_e1", "cloud:VirtualPrivateCloud", "cloud:CloudRegion", "cloud:deployedInRegion"),
      makeEdge("cld_e2", "cloud:Subnet", "cloud:VirtualPrivateCloud", "cloud:partOfVpc"),
      makeEdge("cld_e3", "cloud:KubernetesCluster", "cloud:Subnet", "cloud:runsInSubnet"),
      makeEdge("cld_e4", "cloud:Namespace", "cloud:KubernetesCluster", "cloud:namespaceInCluster"),
      makeEdge("cld_e5", "cloud:MicroserviceWorkload", "cloud:Namespace", "cloud:scheduledInNamespace"),
      makeEdge("cld_e6", "cloud:ServiceMesh", "cloud:EnvoyProxy", "cloud:configuresProxy"),
      makeEdge("cld_e7", "cloud:APIGateway", "cloud:EnvoyProxy", "cloud:backedByProxy"),
      makeEdge("cld_e8", "cloud:MicroserviceWorkload", "cloud:AIGateway", "cloud:invokesModelVia"),
      makeEdge("cld_e9", "cloud:MicroserviceWorkload", "cloud:MCPServer", "cloud:invokesToolsVia"),
      makeEdge("cld_e10", "shacl:ZeroTrustNetworkPolicy", "cloud:ServiceMesh", "sh:targetClass"),
    ],
  };

  const cicdDeploy: OntologyLayerModule = {
    id: "cicd-deploy-domain",
    name: "CI/CD & GitOps Deployment",
    tier: 3,
    description:
      "Git repositories, CI pipelines, signed container images, SBOMs, ArgoCD GitOps sync, and canary rollouts.",
    graphs: [
      {
        id: "cicd-deploy-domain",
        label: "CI/CD & GitOps Deployment",
        tier: 3,
        domain: "cicd-deploy",
        colorToken: "tier-3",
        description: "Build pipelines, SLSA provenance, SBOMs, and progressive delivery.",
      },
    ],
    nodes: makeNodes(3, "cicd-deploy-domain", [
      {
        id: "cicd:GitRepository",
        label: "Git Repository",
        kind: "class",
        description: "Versioned source code and declarative infrastructure repository.",
      },
      {
        id: "cicd:PipelineRun",
        label: "CI/CD Pipeline Run",
        kind: "class",
        description: "Automated build, test, security scan, and provenance attestation execution.",
      },
      {
        id: "cicd:ContainerImage",
        label: "OCI Container Image",
        kind: "class",
        description: "Immutable digest-addressed runtime image produced by CI.",
      },
      {
        id: "cicd:SBOM",
        label: "SBOM (CycloneDX/SPDX)",
        kind: "class",
        description: "Machine-readable inventory of third-party packages and licenses.",
      },
      {
        id: "cicd:ArtifactSignature",
        label: "Cosign / SLSA Attestation",
        kind: "class",
        description: "Cryptographic signature verifying build provenance before admission.",
      },
      {
        id: "cicd:CanaryRollout",
        label: "Canary Rollout",
        kind: "class",
        description: "Progressive GitOps traffic-shift deployment governed by SLO gates.",
      },
      {
        id: "shacl:ReleaseProvenanceGate",
        label: "Release Provenance Gate",
        kind: "shape",
        description: "Admission constraint blocking unsigned or SBOM-missing production artifacts.",
        constraints: [
          "Every production ContainerImage must carry ArtifactSignature",
          "SBOM must be generated during PipelineRun",
        ],
      },
    ]),
    edges: [
      makeEdge("cicd_e1", "cicd:PipelineRun", "cicd:GitRepository", "cicd:triggeredByRepo"),
      makeEdge("cicd_e2", "cicd:ContainerImage", "cicd:PipelineRun", "prov:wasGeneratedBy"),
      makeEdge("cicd_e3", "cicd:SBOM", "cicd:ContainerImage", "cicd:inventoriesImage"),
      makeEdge("cicd_e4", "cicd:ArtifactSignature", "cicd:ContainerImage", "cicd:attestsImage"),
      makeEdge("cicd_e5", "cicd:CanaryRollout", "cicd:ContainerImage", "cicd:deploysImage"),
      makeEdge("cicd_e6", "shacl:ReleaseProvenanceGate", "cicd:CanaryRollout", "sh:targetClass"),
    ],
  };

  const secScan: OntologyLayerModule = {
    id: "secscan-appsec-domain",
    name: "Security Scanning & DevSecOps",
    tier: 3,
    description:
      "SAST, SCA, OCI container scanning, prompt-injection guardrails, CVE findings, and admission gates.",
    graphs: [
      {
        id: "secscan-appsec-domain",
        label: "Security Scanning & DevSecOps",
        tier: 3,
        domain: "secscan",
        colorToken: "tier-3",
        description: "Automated code, dependency, image, and AI guardrail scanning.",
      },
    ],
    nodes: makeNodes(3, "secscan-appsec-domain", [
      {
        id: "sec:SASTScan",
        label: "SAST Code Scan",
        kind: "class",
        description: "Static application security analysis over source AST and taint paths.",
      },
      {
        id: "sec:SCAScan",
        label: "SCA Dependency Scan",
        kind: "class",
        description: "Software composition analysis evaluating SBOMs for vulnerable dependencies.",
      },
      {
        id: "sec:ContainerImageScan",
        label: "Container Image Scan",
        kind: "class",
        description: "OS and language layer vulnerability scan against OCI images.",
      },
      {
        id: "sec:PromptInjectionGuard",
        label: "AI Prompt Guardrail",
        kind: "class",
        description: "Runtime classifier scanning LLM prompts/tool calls for injection or PII leaks.",
      },
      {
        id: "sec:VulnerabilityFinding",
        label: "Vulnerability Finding (CVE)",
        kind: "class",
        description: "Tracked CVE/CWE finding with CVSS score and remediation status.",
      },
      {
        id: "shacl:CriticalCVEBlockPolicy",
        label: "Critical CVE Block Policy",
        kind: "shape",
        description: "SHACL gate failing builds or rollouts with unmitigated CVSS >= 9.0 findings.",
        constraints: [
          "Block deployment if VulnerabilityFinding has CVSS >= 9.0 and status=open",
          "PromptInjectionGuard required on AIGateway ingress",
        ],
      },
    ]),
    edges: [
      makeEdge("sec_e1", "sec:SASTScan", "sec:VulnerabilityFinding", "sec:emitsFinding"),
      makeEdge("sec_e2", "sec:SCAScan", "sec:VulnerabilityFinding", "sec:emitsFinding"),
      makeEdge("sec_e3", "sec:ContainerImageScan", "sec:VulnerabilityFinding", "sec:emitsFinding"),
      makeEdge("sec_e4", "shacl:CriticalCVEBlockPolicy", "sec:VulnerabilityFinding", "sh:targetClass"),
    ],
  };

  const opsOnCall: OntologyLayerModule = {
    id: "ops-oncall-domain",
    name: "SRE Operations & On-Call PagerDuty",
    tier: 3,
    description:
      "Service Level Objectives (SLOs), error budgets, PagerDuty services, escalation policies, on-call responders, and runbooks.",
    graphs: [
      {
        id: "ops-oncall-domain",
        label: "SRE Operations & On-Call PagerDuty",
        tier: 3,
        domain: "ops-oncall",
        colorToken: "tier-3",
        description: "SLO burn alerts, PagerDuty escalation chains, and automated runbooks.",
      },
    ],
    nodes: makeNodes(3, "ops-oncall-domain", [
      {
        id: "ops:SLO",
        label: "Service Level Objective",
        kind: "class",
        description: "Availability/latency reliability target (e.g., 99.95% p99 < 400ms).",
      },
      {
        id: "ops:PagerDutyService",
        label: "PagerDuty Service",
        kind: "class",
        description: "Alert routing service binding telemetry monitors to an escalation policy.",
      },
      {
        id: "ops:EscalationPolicy",
        label: "Escalation Policy",
        kind: "class",
        description: "Multi-tier on-call notification schedule and SLA escalation chain.",
      },
      {
        id: "ops:OnCallEngineer",
        label: "On-Call SRE Engineer",
        kind: "class",
        description: "Primary or secondary responder holding active operational rotation.",
      },
      {
        id: "ops:IncidentPage",
        label: "PagerDuty Incident Page",
        kind: "class",
        description: "Paged operational incident triggered by SLO burn or synthetic probe failure.",
      },
      {
        id: "ops:Runbook",
        label: "Operational Runbook",
        kind: "class",
        description: "Executable triage and rollback procedure linked to a service.",
      },
      {
        id: "shacl:OnCallEscalationRule",
        label: "On-Call Escalation SLA",
        kind: "shape",
        description: "Requires primary + backup escalation targets and Sev-1 ack <= 5 minutes.",
        constraints: [
          "PagerDutyService must bind an EscalationPolicy with >= 2 tiers",
          "Sev-1 IncidentPage ack SLA <= 5m",
        ],
      },
    ]),
    edges: [
      makeEdge("ops_e1", "ops:PagerDutyService", "ops:SLO", "ops:monitorsSlo"),
      makeEdge("ops_e2", "ops:PagerDutyService", "ops:EscalationPolicy", "ops:usesPolicy"),
      makeEdge("ops_e3", "ops:EscalationPolicy", "ops:OnCallEngineer", "ops:pagesEngineer"),
      makeEdge("ops_e4", "ops:IncidentPage", "ops:PagerDutyService", "ops:pagedOnService"),
      makeEdge("ops_e5", "ops:IncidentPage", "ops:Runbook", "ops:referencesRunbook"),
      makeEdge("ops_e6", "shacl:OnCallEscalationRule", "ops:EscalationPolicy", "sh:targetClass"),
    ],
  };

  const socCirt: OntologyLayerModule = {
    id: "soc-cirt-domain",
    name: "SOC & CIRT Incident Response",
    tier: 3,
    description:
      "SIEM correlation rules, security alerts, CIRT cases, SOC analysts, and automated containment actions.",
    graphs: [
      {
        id: "soc-cirt-domain",
        label: "SOC & CIRT Incident Response",
        tier: 3,
        domain: "soc-cirt",
        colorToken: "tier-3",
        description: "Security Operations Center triage and Cyber Incident Response Team containment.",
      },
    ],
    nodes: makeNodes(3, "soc-cirt-domain", [
      {
        id: "soc:SIEMCorrelationRule",
        label: "SIEM Correlation Rule",
        kind: "class",
        description: "Detection rule correlating gateway, audit, and eBPF runtime telemetry.",
      },
      {
        id: "soc:SecurityAlert",
        label: "Security Alert",
        kind: "class",
        description: "High-signal security detection emitted to SOC queue.",
      },
      {
        id: "soc:CIRTIncident",
        label: "CIRT Incident Case",
        kind: "class",
        description: "Declared cyber incident coordinated by the Computer Incident Response Team.",
      },
      {
        id: "soc:SOCAnalyst",
        label: "SOC / CIRT Analyst",
        kind: "class",
        description: "Responder triaging alerts, forensics, and containment playbooks.",
      },
      {
        id: "soc:ContainmentAction",
        label: "Containment Action",
        kind: "class",
        description: "Defensive isolation (revoke token, Envoy rate-limit, Istio deny policy).",
      },
      {
        id: "shacl:CIRTContainmentPlaybook",
        label: "CIRT Containment SLA",
        kind: "shape",
        description: "Requires automated or analyst containment within 15 minutes for critical alerts.",
        constraints: [
          "Critical CIRTIncident must trigger ContainmentAction <= 15m",
          "Preserve immutable audit trail on every ContainmentAction",
        ],
      },
    ]),
    edges: [
      makeEdge("soc_e1", "soc:SecurityAlert", "soc:SIEMCorrelationRule", "soc:triggeredByRule"),
      makeEdge("soc_e2", "soc:CIRTIncident", "soc:SecurityAlert", "soc:escalatedFromAlert"),
      makeEdge("soc_e3", "soc:CIRTIncident", "soc:SOCAnalyst", "soc:assignedAnalyst"),
      makeEdge("soc_e4", "soc:ContainmentAction", "soc:CIRTIncident", "soc:mitigatesIncident"),
      makeEdge("soc_e5", "shacl:CIRTContainmentPlaybook", "soc:CIRTIncident", "sh:targetClass"),
    ],
  };

  const saasVertical: OntologyLayerModule = {
    id: "saas-dev-vertical",
    name: "SaaS Developer Platform Vertical",
    tier: 3,
    description:
      "Multi-tenant SaaS developer platform concepts: tenants, workspaces, developer portal, SDKs, and AI agent workflows.",
    graphs: [
      {
        id: "saas-dev-vertical",
        label: "SaaS Developer Platform Vertical",
        tier: 3,
        domain: "saas-vertical",
        colorToken: "tier-3",
        description: "Developer-facing SaaS tenancy, portals, agent workflows, and metered billing.",
      },
    ],
    nodes: makeNodes(3, "saas-dev-vertical", [
      {
        id: "saas:DeveloperTenant",
        label: "Developer Organization Tenant",
        kind: "class",
        description: "B2B customer software engineering organization subscribing to the SaaS platform.",
      },
      {
        id: "saas:DeveloperPortal",
        label: "Developer Portal",
        kind: "class",
        description: "Self-service API key, MCP tool catalog, and observability web control plane.",
      },
      {
        id: "saas:LLMAgentWorkflow",
        label: "AI Agent Workflow",
        kind: "class",
        description: "Multi-step developer assistant workflow invoking LiteLLM + MCP tools.",
      },
      {
        id: "saas:UsageMeteringRecord",
        label: "Usage Metering Record",
        kind: "class",
        description: "Billable token, API request, and compute-second telemetry record.",
      },
    ]),
    edges: [
      makeEdge("saas_e1", "saas:LLMAgentWorkflow", "saas:DeveloperTenant", "saas:belongsToTenant"),
      makeEdge("saas_e2", "saas:DeveloperPortal", "saas:DeveloperTenant", "saas:servesTenant"),
      makeEdge("saas_e3", "saas:UsageMeteringRecord", "saas:LLMAgentWorkflow", "saas:metersWorkflow"),
    ],
  };

  return [
    cloudInfra,
    cicdDeploy,
    secScan,
    opsOnCall,
    socCirt,
    saasVertical,
  ];
}

/** Tier 4: Live Infrastructure, VPC/Subnets/K8s, Microservices/MCP/Istio/Envoy/LiteLLM, CI/CD, and Ops/SOC KGs. */
export function createSaasDevOpsTier4Modules(): readonly OntologyLayerModule[] {
  const cloudNetworkKg: OntologyLayerModule = {
    id: "kg-cloud-network",
    name: "Cloud VPC, Subnets & K8s Mesh KG",
    tier: 4,
    description:
      "Production cloud VPC, public/private subnets, EKS cluster, namespaces, Istio mesh, Envoy edge proxy, and Kong API gateway.",
    graphs: [
      {
        id: "kg-cloud-network",
        label: "Cloud VPC, Subnets & K8s Mesh KG",
        tier: 4,
        domain: "cloud-topology",
        colorToken: "tier-4",
        description: "VPC CIDR topology, subnets, K8s cluster, Istio control plane, Envoy, and API gateway.",
      },
    ],
    nodes: makeNodes(4, "kg-cloud-network", [
      {
        id: "inst:aws_us_east_1",
        label: "aws-us-east-1",
        kind: "instance",
        description: "Primary North America cloud production region.",
        properties: { provider: "AWS", zones: ["us-east-1a", "us-east-1b", "us-east-1c"] },
      },
      {
        id: "inst:vpc_prod_core",
        label: "vpc-prod-core (10.42.0.0/16)",
        kind: "instance",
        description: "Production VPC hosting edge gateways, Kubernetes workloads, and AI mesh.",
        properties: { cidr: "10.42.0.0/16", flowLogs: true },
      },
      {
        id: "inst:subnet_ingress_dmz",
        label: "subnet-ingress-dmz (10.42.1.0/24)",
        kind: "instance",
        description: "Public DMZ subnet terminating TLS at Envoy/Kong edge.",
        properties: { cidr: "10.42.1.0/24", visibility: "public" },
      },
      {
        id: "inst:subnet_k8s_app",
        label: "subnet-k8s-app (10.42.16.0/20)",
        kind: "instance",
        description: "Private workload subnet hosting Kubernetes worker nodes and microservices.",
        properties: { cidr: "10.42.16.0/20", visibility: "private" },
      },
      {
        id: "inst:subnet_ai_data",
        label: "subnet-ai-mcp (10.42.32.0/20)",
        kind: "instance",
        description: "Isolated private subnet hosting LiteLLM AI Gateway and MCP tool servers.",
        properties: { cidr: "10.42.32.0/20", visibility: "isolated-private" },
      },
      {
        id: "inst:eks_prod_cluster",
        label: "eks-prod-us-east-01",
        kind: "instance",
        description: "Production Kubernetes 1.31 cluster with Cilium CNI and Pod Security Standards.",
        properties: { k8sVersion: "1.31", nodes: 24 },
      },
      {
        id: "inst:ns_gateway_system",
        label: "ns/gateway-system",
        kind: "instance",
        description: "Kubernetes namespace for Envoy edge, Kong API Gateway, and Istio ingress.",
      },
      {
        id: "inst:ns_ai_mesh",
        label: "ns/ai-mesh",
        kind: "instance",
        description: "Kubernetes namespace for LiteLLM AI Gateway, orchestrator, and MCP servers.",
      },
      {
        id: "inst:istio_mesh_prod",
        label: "istio-mesh-prod (mTLS STRICT)",
        kind: "instance",
        description: "Istio service mesh issuing SPIFFE workload identities across namespaces.",
        properties: { mtlsMode: "STRICT", controlPlane: "istiod-1.24" },
      },
      {
        id: "inst:envoy_edge_proxy",
        label: "envoy-edge-proxy",
        kind: "instance",
        description: "Envoy L7 proxy handling HTTP/2, gRPC transcoding, rate limits, and xDS.",
        properties: { version: "1.32", alpn: "h2,http/1.1" },
      },
      {
        id: "inst:kong_api_gateway",
        label: "kong-api-gateway",
        kind: "instance",
        description: "External API Gateway enforcing OIDC/JWT auth and developer API keys.",
        properties: { auth: "OIDC+JWT", rateLimitRpm: 12000 },
      },
    ]),
    edges: [
      makeEdge("knet_e1", "inst:vpc_prod_core", "inst:aws_us_east_1", "cloud:deployedInRegion"),
      makeEdge("knet_e2", "inst:subnet_ingress_dmz", "inst:vpc_prod_core", "cloud:partOfVpc"),
      makeEdge("knet_e3", "inst:subnet_k8s_app", "inst:vpc_prod_core", "cloud:partOfVpc"),
      makeEdge("knet_e4", "inst:subnet_ai_data", "inst:vpc_prod_core", "cloud:partOfVpc"),
      makeEdge("knet_e5", "inst:eks_prod_cluster", "inst:subnet_k8s_app", "cloud:runsInSubnet"),
      makeEdge("knet_e6", "inst:eks_prod_cluster", "inst:subnet_ai_data", "cloud:runsInSubnet"),
      makeEdge("knet_e7", "inst:ns_gateway_system", "inst:eks_prod_cluster", "cloud:namespaceInCluster"),
      makeEdge("knet_e8", "inst:ns_ai_mesh", "inst:eks_prod_cluster", "cloud:namespaceInCluster"),
      makeEdge("knet_e9", "inst:kong_api_gateway", "inst:subnet_ingress_dmz", "cloud:exposedInSubnet"),
      makeEdge("knet_e10", "inst:kong_api_gateway", "inst:envoy_edge_proxy", "cloud:routesViaProxy"),
      makeEdge("knet_e11", "inst:istio_mesh_prod", "inst:envoy_edge_proxy", "cloud:configuresProxy"),
    ],
  };

  const microservicesAiKg: OntologyLayerModule = {
    id: "kg-microservices-ai",
    name: "Microservices, MCP & LiteLLM Gateway KG",
    tier: 4,
    description:
      "Live SaaS microservices, MCP tool servers, LiteLLM multi-provider AI gateway, and developer tenant workloads.",
    graphs: [
      {
        id: "kg-microservices-ai",
        label: "Microservices, MCP & LiteLLM Gateway KG",
        tier: 4,
        domain: "ai-microservices",
        colorToken: "tier-4",
        description: "Microservices, MCP servers, LiteLLM AI gateway, and SaaS tenant orchestration.",
      },
    ],
    nodes: makeNodes(4, "kg-microservices-ai", [
      {
        id: "inst:litellm_gateway",
        label: "litellm-ai-gateway",
        kind: "instance",
        description: "LiteLLM proxy load-balancing Gemini/Claude/OpenAI with per-tenant budgets.",
        properties: { models: ["gemini-pro", "claude-sonnet", "gpt-5"], fallback: true },
      },
      {
        id: "inst:mcp_codegraph_srv",
        label: "mcp-codegraph-server",
        kind: "instance",
        description: "MCP server providing semantic codebase AST & call-graph exploration tools.",
        properties: { transport: "streamable-http", protocol: "MCP-2025-06" },
      },
      {
        id: "inst:mcp_deploy_srv",
        label: "mcp-argocd-deploy-server",
        kind: "instance",
        description: "MCP server exposing read/sync tools for ArgoCD rollouts and K8s health.",
        properties: { transport: "streamable-http", rbac: "scoped-token" },
      },
      {
        id: "inst:mcp_secops_srv",
        label: "mcp-secops-triage-server",
        kind: "instance",
        description: "MCP server querying SIEM alerts, Trivy CVEs, and PagerDuty status.",
        properties: { transport: "streamable-http", auditLogged: true },
      },
      {
        id: "inst:svc_agent_orchestrator",
        label: "svc-agent-orchestrator",
        kind: "instance",
        description: "Core microservice coordinating AI agent workflows via LiteLLM and MCP.",
        properties: { replicas: 6, language: "TypeScript/Node" },
      },
      {
        id: "inst:svc_auth_oidc",
        label: "svc-auth-oidc",
        kind: "instance",
        description: "Tenant SSO, OIDC token exchange, and short-lived SPIFFE/JWT issuer.",
      },
      {
        id: "inst:svc_billing_meter",
        label: "svc-billing-meter",
        kind: "instance",
        description: "Aggregates token and MCP tool usage metering records per tenant.",
      },
      {
        id: "inst:svc_tenant_portal",
        label: "svc-developer-portal",
        kind: "instance",
        description: "Web SaaS developer portal for API keys, quotas, and workflow telemetry.",
      },
      {
        id: "inst:tenant_acme_dev",
        label: "Acme Cloud Engineering (Tenant)",
        kind: "instance",
        description: "Enterprise developer SaaS customer running automated coding/DevSecOps agents.",
        properties: { plan: "Enterprise", monthlyTokenCapM: 250 },
      },
    ]),
    edges: [
      makeEdge("ksvc_e1", "inst:svc_tenant_portal", "inst:svc_auth_oidc", "cloud:authenticatesVia"),
      makeEdge("ksvc_e2", "inst:svc_tenant_portal", "inst:svc_agent_orchestrator", "cloud:dispatchesTo"),
      makeEdge("ksvc_e3", "inst:svc_agent_orchestrator", "inst:litellm_gateway", "cloud:invokesModelVia"),
      makeEdge("ksvc_e4", "inst:svc_agent_orchestrator", "inst:mcp_codegraph_srv", "cloud:invokesToolsVia"),
      makeEdge("ksvc_e5", "inst:svc_agent_orchestrator", "inst:mcp_deploy_srv", "cloud:invokesToolsVia"),
      makeEdge("ksvc_e6", "inst:svc_agent_orchestrator", "inst:mcp_secops_srv", "cloud:invokesToolsVia"),
      makeEdge("ksvc_e7", "inst:litellm_gateway", "inst:svc_billing_meter", "saas:emitsUsageTo"),
      makeEdge("ksvc_e8", "inst:tenant_acme_dev", "inst:svc_tenant_portal", "saas:usesPortal"),
    ],
  };

  const cicdSecscanKg: OntologyLayerModule = {
    id: "kg-cicd-secscan",
    name: "CI/CD Pipelines & DevSecOps Scans KG",
    tier: 4,
    description:
      "Live Git repo, pipeline execution, SAST/SCA/Trivy scans, signed OCI image, SBOM, and ArgoCD canary rollout.",
    graphs: [
      {
        id: "kg-cicd-secscan",
        label: "CI/CD Pipelines & DevSecOps Scans KG",
        tier: 4,
        domain: "cicd-secscan",
        colorToken: "tier-4",
        description: "Build provenance, SAST/SCA/container scan results, and canary deployment.",
      },
    ],
    nodes: makeNodes(4, "kg-cicd-secscan", [
      {
        id: "inst:repo_agent_orch",
        label: "repo/agent-orchestrator",
        kind: "instance",
        description: "Monorepo for svc-agent-orchestrator and Helm/Kustomize manifests.",
      },
      {
        id: "inst:pipeline_run_942",
        label: "ci-run-#942 (main)",
        kind: "event",
        description: "GitHub Actions / runner execution building v2.4.1 release.",
        properties: { status: "passed", durationSec: 184 },
      },
      {
        id: "inst:scan_sast_semgrep",
        label: "scan-sast-semgrep-#942",
        kind: "event",
        description: "Semgrep SAST rule scan reporting 0 critical findings.",
        properties: { critical: 0, high: 0 },
      },
      {
        id: "inst:scan_trivy_img",
        label: "scan-trivy-oci-#942",
        kind: "event",
        description: "Trivy container scan detecting 1 medium CVE (patched in base).",
        properties: { critical: 0, medium: 1 },
      },
      {
        id: "inst:img_agent_orch_v2_4",
        label: "ghcr.io/.../agent-orch:v2.4.1",
        kind: "instance",
        description: "Signed OCI image digest sha256:9f4a...c81e.",
      },
      {
        id: "inst:sbom_agent_orch_v2_4",
        label: "sbom-agent-orch-v2.4.1.cdx",
        kind: "instance",
        description: "CycloneDX 1.5 SBOM attached to OCI registry.",
      },
      {
        id: "inst:sig_cosign_v2_4",
        label: "cosign-slsa-v2.4.1",
        kind: "instance",
        description: "Sigstore Cosign keyless signature + SLSA v1.0 provenance attestation.",
      },
      {
        id: "inst:argocd_canary_prod",
        label: "argocd-canary-orch-v2.4.1",
        kind: "event",
        description: "Argo Rollouts canary promotion (25% -> 100%) on eks-prod-us-east-01.",
        properties: { weightPct: 100, errorBudgetOk: true },
      },
      {
        id: "inst:cve_2026_4108",
        label: "CVE-2026-4108 (CVSS 5.3)",
        kind: "instance",
        description: "Medium severity HTTP parser advisory flagged by Trivy and tracked.",
        properties: { cvss: 5.3, severity: "MEDIUM", status: "mitigated" },
      },
    ]),
    edges: [
      makeEdge("kcicd_e1", "inst:pipeline_run_942", "inst:repo_agent_orch", "cicd:triggeredByRepo"),
      makeEdge("kcicd_e2", "inst:scan_sast_semgrep", "inst:repo_agent_orch", "sec:scansRepo"),
      makeEdge("kcicd_e3", "inst:img_agent_orch_v2_4", "inst:pipeline_run_942", "prov:wasGeneratedBy"),
      makeEdge("kcicd_e4", "inst:sbom_agent_orch_v2_4", "inst:img_agent_orch_v2_4", "cicd:inventoriesImage"),
      makeEdge("kcicd_e5", "inst:sig_cosign_v2_4", "inst:img_agent_orch_v2_4", "cicd:attestsImage"),
      makeEdge("kcicd_e6", "inst:scan_trivy_img", "inst:img_agent_orch_v2_4", "sec:scansImage"),
      makeEdge("kcicd_e7", "inst:scan_trivy_img", "inst:cve_2026_4108", "sec:emitsFinding"),
      makeEdge("kcicd_e8", "inst:argocd_canary_prod", "inst:img_agent_orch_v2_4", "cicd:deploysImage"),
    ],
  };

  const opsSocCirtKg: OntologyLayerModule = {
    id: "kg-ops-soc-cirt",
    name: "SRE PagerDuty, SOC & CIRT Operations KG",
    tier: 4,
    description:
      "Live SLOs, PagerDuty on-call rotation, SIEM prompt-exfiltration detection, CIRT incident case, and Envoy/Istio containment.",
    graphs: [
      {
        id: "kg-ops-soc-cirt",
        label: "SRE PagerDuty, SOC & CIRT Operations KG",
        tier: 4,
        domain: "ops-soc-cirt",
        colorToken: "tier-4",
        description: "PagerDuty alerts, SRE escalation, SIEM rules, CIRT case, and workload containment.",
      },
    ],
    nodes: makeNodes(4, "kg-ops-soc-cirt", [
      {
        id: "inst:slo_ai_gateway_9995",
        label: "slo-litellm-99.95",
        kind: "instance",
        description: "99.95% availability and p99 < 450ms TTFT SLO for LiteLLM AI Gateway.",
        properties: { targetPct: 99.95, remainingBudgetPct: 84.2 },
      },
      {
        id: "inst:pd_service_ai_edge",
        label: "pd-svc-ai-gateway-edge",
        kind: "instance",
        description: "PagerDuty production service for LiteLLM and Envoy AI ingress.",
      },
      {
        id: "inst:pd_policy_sev1",
        label: "pd-escalation-sev1",
        kind: "instance",
        description: "Primary SRE -> Secondary SRE -> Engineering Manager 5-min escalation.",
      },
      {
        id: "inst:oncall_sre_primary",
        label: "Marcus Chen (Primary SRE)",
        kind: "instance",
        description: "On-call Staff SRE holding current PagerDuty primary rotation.",
      },
      {
        id: "inst:page_latency_spike_118",
        label: "PD-Page #118 (TTFT Latency Spike)",
        kind: "event",
        description: "Sev-2 PagerDuty incident triggered by upstream LLM provider tail latency.",
        properties: { severity: "sev2", ackSeconds: 42 },
      },
      {
        id: "inst:siem_prompt_exfil_rule",
        label: "siem-rule-mcp-egress-anomaly",
        kind: "instance",
        description: "SIEM correlation rule flagging unexpected external egress from MCP pods.",
      },
      {
        id: "inst:sec_alert_egress_anomaly",
        label: "SIEM-Alert #704 (MCP Egress Probe)",
        kind: "event",
        description: "Blocked outbound DNS/HTTP probe detected by Envoy + Cilium telemetry.",
        properties: { severity: "high", blocked: true },
      },
      {
        id: "inst:cirt_case_2026_07",
        label: "CIRT-2026-07 (Prompt Exfil Attempt)",
        kind: "event",
        description: "CIRT case tracking indirect prompt-injection attempt via MCP tool payload.",
        properties: { status: "contained", ttcMinutes: 4 },
      },
      {
        id: "inst:soc_lead_elena",
        label: "Elena Rostova (SOC Lead)",
        kind: "instance",
        description: "Lead CIRT incident commander triaging alert #704.",
      },
      {
        id: "inst:action_envoy_quarantine",
        label: "contain-envoy-ratelimit-deny",
        kind: "event",
        description: "Automated Istio AuthorizationPolicy + Envoy rate-limit isolating tenant key.",
      },
    ]),
    edges: [
      makeEdge("kops_e1", "inst:pd_service_ai_edge", "inst:slo_ai_gateway_9995", "ops:monitorsSlo"),
      makeEdge("kops_e2", "inst:pd_service_ai_edge", "inst:pd_policy_sev1", "ops:usesPolicy"),
      makeEdge("kops_e3", "inst:pd_policy_sev1", "inst:oncall_sre_primary", "ops:pagesEngineer"),
      makeEdge("kops_e4", "inst:page_latency_spike_118", "inst:pd_service_ai_edge", "ops:pagedOnService"),
      makeEdge("kops_e5", "inst:sec_alert_egress_anomaly", "inst:siem_prompt_exfil_rule", "soc:triggeredByRule"),
      makeEdge("kops_e6", "inst:cirt_case_2026_07", "inst:sec_alert_egress_anomaly", "soc:escalatedFromAlert"),
      makeEdge("kops_e7", "inst:cirt_case_2026_07", "inst:soc_lead_elena", "soc:assignedAnalyst"),
      makeEdge("kops_e8", "inst:action_envoy_quarantine", "inst:cirt_case_2026_07", "soc:mitigatesIncident"),
    ],
  };

  return [cloudNetworkKg, microservicesAiKg, cicdSecscanKg, opsSocCirtKg];
}

function createCrossLayerLinks(): OntologyEdge[] {
  return [
    // Tier 2 -> Tier 1 (BFO 2020)
    makeEdge("x_cco_art_bfo", "cco:Artifact", "bfo:BFO_0000030", "rdfs:subClassOf"),
    makeEdge("x_cco_fac_bfo", "cco:Facility", "bfo:BFO_0000030", "rdfs:subClassOf"),
    makeEdge("x_cco_agt_bfo", "cco:Agent", "bfo:BFO_0000040", "rdfs:subClassOf"),
    makeEdge("x_cco_ice_bfo", "cco:InformationContentEntity", "bfo:BFO_0000031", "rdfs:subClassOf"),
    makeEdge("x_cco_act_bfo", "cco:Act", "bfo:BFO_0000015", "rdfs:subClassOf"),
    makeEdge("x_iao_ice_bfo", "iao:IAO_0000030", "bfo:BFO_0000031", "rdfs:subClassOf"),
    makeEdge("x_iao_plan_cco", "iao:IAO_0000104", "cco:DirectiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_swo_lic_cco", "swo:SWO_0000002", "cco:DirectiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_swo_ver_cco", "swo:SWO_0000147", "cco:DescriptiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_prov_ent_bfo", "prov:Entity", "bfo:BFO_0000002", "rdfs:subClassOf"),
    makeEdge("x_prov_act_bfo", "prov:Activity", "bfo:BFO_0000015", "rdfs:subClassOf"),
    makeEdge("x_prov_agt_cco", "prov:Agent", "cco:Agent", "rdfs:subClassOf"),
    makeEdge("x_prov_sw_swo", "prov:SoftwareAgent", "swo:SWO_0000001", "rdfs:subClassOf"),
    makeEdge("x_uco_obs_cco", "uco:ObservableObject", "cco:InformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_uco_act_cco", "uco:CyberAction", "cco:Act", "rdfs:subClassOf"),
    makeEdge("x_d3f_art_bfo", "d3f:DigitalArtifact", "bfo:BFO_0000031", "rdfs:subClassOf"),
    makeEdge("x_d3f_def_iao", "d3f:DefensiveTechnique", "iao:IAO_0000104", "rdfs:subClassOf"),
    makeEdge("x_d3f_det_bfo", "d3f:Detection", "bfo:BFO_0000015", "rdfs:subClassOf"),

    // Tier 3 -> Tier 2 / Tier 1
    makeEdge("x_cld_reg_bfo", "cloud:CloudRegion", "bfo:BFO_0000029", "rdfs:subClassOf"),
    makeEdge("x_cld_vpc_cco", "cloud:VirtualPrivateCloud", "cco:DirectiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_cld_sub_bfo", "cloud:Subnet", "bfo:BFO_0000029", "rdfs:subClassOf"),
    makeEdge("x_cld_sg_d3f", "cloud:SecurityGroup", "d3f:Isolation", "rdfs:subClassOf"),
    makeEdge("x_cld_k8s_bfo", "cloud:KubernetesCluster", "bfo:BFO_0000027", "rdfs:subClassOf"),
    makeEdge("x_cld_ns_bfo", "cloud:Namespace", "bfo:BFO_0000029", "rdfs:subClassOf"),
    makeEdge("x_cld_mesh_swo", "cloud:ServiceMesh", "swo:SWO_0000001", "rdfs:subClassOf"),
    makeEdge("x_cld_envoy_swo", "cloud:EnvoyProxy", "prov:SoftwareAgent", "rdfs:subClassOf"),
    makeEdge("x_cld_apigw_swo", "cloud:APIGateway", "prov:SoftwareAgent", "rdfs:subClassOf"),
    makeEdge("x_cld_aigw_swo", "cloud:AIGateway", "prov:SoftwareAgent", "rdfs:subClassOf"),
    makeEdge("x_cld_mcp_spec", "cloud:MCPServer", "swo:SWO_1100075", "rdfs:subClassOf"),
    makeEdge("x_cld_ms_swo", "cloud:MicroserviceWorkload", "swo:SWO_0000001", "rdfs:subClassOf"),

    makeEdge("x_cicd_repo_prov", "cicd:GitRepository", "prov:Entity", "rdfs:subClassOf"),
    makeEdge("x_cicd_run_prov", "cicd:PipelineRun", "prov:Activity", "rdfs:subClassOf"),
    makeEdge("x_cicd_img_swo", "cicd:ContainerImage", "swo:SWO_0000147", "rdfs:subClassOf"),
    makeEdge("x_cicd_sbom_iao", "cicd:SBOM", "iao:IAO_0000027", "rdfs:subClassOf"),
    makeEdge("x_cicd_sig_cco", "cicd:ArtifactSignature", "cco:DescriptiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_cicd_can_cco", "cicd:CanaryRollout", "cco:Act", "rdfs:subClassOf"),

    makeEdge("x_sec_sast_d3f", "sec:SASTScan", "d3f:Detection", "rdfs:subClassOf"),
    makeEdge("x_sec_sca_d3f", "sec:SCAScan", "d3f:Detection", "rdfs:subClassOf"),
    makeEdge("x_sec_img_d3f", "sec:ContainerImageScan", "d3f:Detection", "rdfs:subClassOf"),
    makeEdge("x_sec_guard_d3f", "sec:PromptInjectionGuard", "d3f:DefensiveTechnique", "rdfs:subClassOf"),
    makeEdge("x_sec_cve_uco", "sec:VulnerabilityFinding", "uco:ObservableObject", "rdfs:subClassOf"),

    makeEdge("x_ops_slo_iao", "ops:SLO", "iao:IAO_0000104", "rdfs:subClassOf"),
    makeEdge("x_ops_pd_swo", "ops:PagerDutyService", "prov:SoftwareAgent", "rdfs:subClassOf"),
    makeEdge("x_ops_pol_cco", "ops:EscalationPolicy", "cco:DirectiveInformationContentEntity", "rdfs:subClassOf"),
    makeEdge("x_ops_eng_cco", "ops:OnCallEngineer", "cco:Person", "rdfs:subClassOf"),
    makeEdge("x_ops_page_cco", "ops:IncidentPage", "cco:ActOfCommunication", "rdfs:subClassOf"),
    makeEdge("x_ops_run_iao", "ops:Runbook", "iao:IAO_0000104", "rdfs:subClassOf"),

    makeEdge("x_soc_rule_d3f", "soc:SIEMCorrelationRule", "d3f:Detection", "rdfs:subClassOf"),
    makeEdge("x_soc_alert_uco", "soc:SecurityAlert", "uco:ObservableObject", "rdfs:subClassOf"),
    makeEdge("x_soc_cirt_cco", "soc:CIRTIncident", "cco:Act", "rdfs:subClassOf"),
    makeEdge("x_soc_ana_cco", "soc:SOCAnalyst", "cco:Person", "rdfs:subClassOf"),
    makeEdge("x_soc_iso_d3f", "soc:ContainmentAction", "d3f:Isolation", "rdfs:subClassOf"),

    makeEdge("x_saas_ten_cco", "saas:DeveloperTenant", "cco:Organization", "rdfs:subClassOf"),
    makeEdge("x_saas_port_swo", "saas:DeveloperPortal", "swo:SWO_0000001", "rdfs:subClassOf"),
    makeEdge("x_saas_wf_cco", "saas:LLMAgentWorkflow", "cco:Act", "rdfs:subClassOf"),
    makeEdge("x_saas_mtr_iao", "saas:UsageMeteringRecord", "iao:IAO_0000027", "rdfs:subClassOf"),

    // Tier 3 cross-domain bridges
    makeEdge("x_d3_cicd_sec", "cicd:PipelineRun", "sec:SASTScan", "cicd:executesScan"),
    makeEdge("x_d3_ops_cld", "ops:SLO", "cloud:AIGateway", "ops:measuresService"),
    makeEdge("x_d3_soc_cld", "soc:ContainmentAction", "cloud:EnvoyProxy", "soc:enforcedBy"),
    makeEdge("x_d3_saas_cld", "saas:LLMAgentWorkflow", "cloud:AIGateway", "saas:routesVia"),

    // Tier 4 -> Tier 3 (rdf:type)
    makeEdge("x_t4_reg", "inst:aws_us_east_1", "cloud:CloudRegion", "rdf:type"),
    makeEdge("x_t4_vpc", "inst:vpc_prod_core", "cloud:VirtualPrivateCloud", "rdf:type"),
    makeEdge("x_t4_sub1", "inst:subnet_ingress_dmz", "cloud:Subnet", "rdf:type"),
    makeEdge("x_t4_sub2", "inst:subnet_k8s_app", "cloud:Subnet", "rdf:type"),
    makeEdge("x_t4_sub3", "inst:subnet_ai_data", "cloud:Subnet", "rdf:type"),
    makeEdge("x_t4_eks", "inst:eks_prod_cluster", "cloud:KubernetesCluster", "rdf:type"),
    makeEdge("x_t4_ns1", "inst:ns_gateway_system", "cloud:Namespace", "rdf:type"),
    makeEdge("x_t4_ns2", "inst:ns_ai_mesh", "cloud:Namespace", "rdf:type"),
    makeEdge("x_t4_istio", "inst:istio_mesh_prod", "cloud:ServiceMesh", "rdf:type"),
    makeEdge("x_t4_envoy", "inst:envoy_edge_proxy", "cloud:EnvoyProxy", "rdf:type"),
    makeEdge("x_t4_kong", "inst:kong_api_gateway", "cloud:APIGateway", "rdf:type"),

    makeEdge("x_t4_litellm", "inst:litellm_gateway", "cloud:AIGateway", "rdf:type"),
    makeEdge("x_t4_mcp1", "inst:mcp_codegraph_srv", "cloud:MCPServer", "rdf:type"),
    makeEdge("x_t4_mcp2", "inst:mcp_deploy_srv", "cloud:MCPServer", "rdf:type"),
    makeEdge("x_t4_mcp3", "inst:mcp_secops_srv", "cloud:MCPServer", "rdf:type"),
    makeEdge("x_t4_orch", "inst:svc_agent_orchestrator", "cloud:MicroserviceWorkload", "rdf:type"),
    makeEdge("x_t4_auth", "inst:svc_auth_oidc", "cloud:MicroserviceWorkload", "rdf:type"),
    makeEdge("x_t4_bill", "inst:svc_billing_meter", "cloud:MicroserviceWorkload", "rdf:type"),
    makeEdge("x_t4_port", "inst:svc_tenant_portal", "saas:DeveloperPortal", "rdf:type"),
    makeEdge("x_t4_ten", "inst:tenant_acme_dev", "saas:DeveloperTenant", "rdf:type"),

    makeEdge("x_t4_repo", "inst:repo_agent_orch", "cicd:GitRepository", "rdf:type"),
    makeEdge("x_t4_run", "inst:pipeline_run_942", "cicd:PipelineRun", "rdf:type"),
    makeEdge("x_t4_sast", "inst:scan_sast_semgrep", "sec:SASTScan", "rdf:type"),
    makeEdge("x_t4_trivy", "inst:scan_trivy_img", "sec:ContainerImageScan", "rdf:type"),
    makeEdge("x_t4_img", "inst:img_agent_orch_v2_4", "cicd:ContainerImage", "rdf:type"),
    makeEdge("x_t4_sbom", "inst:sbom_agent_orch_v2_4", "cicd:SBOM", "rdf:type"),
    makeEdge("x_t4_sig", "inst:sig_cosign_v2_4", "cicd:ArtifactSignature", "rdf:type"),
    makeEdge("x_t4_argo", "inst:argocd_canary_prod", "cicd:CanaryRollout", "rdf:type"),
    makeEdge("x_t4_cve", "inst:cve_2026_4108", "sec:VulnerabilityFinding", "rdf:type"),

    makeEdge("x_t4_slo", "inst:slo_ai_gateway_9995", "ops:SLO", "rdf:type"),
    makeEdge("x_t4_pd", "inst:pd_service_ai_edge", "ops:PagerDutyService", "rdf:type"),
    makeEdge("x_t4_pol", "inst:pd_policy_sev1", "ops:EscalationPolicy", "rdf:type"),
    makeEdge("x_t4_eng", "inst:oncall_sre_primary", "ops:OnCallEngineer", "rdf:type"),
    makeEdge("x_t4_page", "inst:page_latency_spike_118", "ops:IncidentPage", "rdf:type"),
    makeEdge("x_t4_siem", "inst:siem_prompt_exfil_rule", "soc:SIEMCorrelationRule", "rdf:type"),
    makeEdge("x_t4_alert", "inst:sec_alert_egress_anomaly", "soc:SecurityAlert", "rdf:type"),
    makeEdge("x_t4_cirt", "inst:cirt_case_2026_07", "soc:CIRTIncident", "rdf:type"),
    makeEdge("x_t4_soc", "inst:soc_lead_elena", "soc:SOCAnalyst", "rdf:type"),
    makeEdge("x_t4_cont", "inst:action_envoy_quarantine", "soc:ContainmentAction", "rdf:type"),

    // Tier 4 inter-graph operational links
    makeEdge("x_t4_gw_ns", "inst:kong_api_gateway", "inst:ns_gateway_system", "cloud:scheduledInNamespace"),
    makeEdge("x_t4_litellm_ns", "inst:litellm_gateway", "inst:ns_ai_mesh", "cloud:scheduledInNamespace"),
    makeEdge("x_t4_orch_ns", "inst:svc_agent_orchestrator", "inst:ns_ai_mesh", "cloud:scheduledInNamespace"),
    makeEdge("x_t4_edge_litellm", "inst:envoy_edge_proxy", "inst:litellm_gateway", "cloud:proxiesTo"),
    makeEdge("x_t4_argo_orch", "inst:argocd_canary_prod", "inst:svc_agent_orchestrator", "cicd:updatesWorkload"),
    makeEdge("x_t4_argo_ns", "inst:argocd_canary_prod", "inst:ns_ai_mesh", "cicd:targetsNamespace"),
    makeEdge("x_t4_slo_litellm", "inst:slo_ai_gateway_9995", "inst:litellm_gateway", "ops:measuresService"),
    makeEdge("x_t4_cont_envoy", "inst:action_envoy_quarantine", "inst:envoy_edge_proxy", "soc:enforcedBy"),
    makeEdge("x_t4_cont_ten", "inst:action_envoy_quarantine", "inst:tenant_acme_dev", "soc:throttlesTenant"),
    makeEdge("x_t4_mcp_sec_siem", "inst:mcp_secops_srv", "inst:siem_prompt_exfil_rule", "soc:queriesRule"),
  ];
}

/** Builds the complete 4-tier SaaS, Cloud, DevSecOps & AI Platform OntologyStackState. */
export function buildSaasDevOpsStack(): OntologyStackState {
  return {
    id: "saas-cloud-devsecops-4tier",
    title: "SaaS Cloud, DevSecOps & AI Platform 4-Tier Ontology (BFO 2020)",
    tier1Foundation: createBfo2020FoundationModule(),
    tier2Middle: [...createSaasDevOpsTier2Modules()],
    tier3Domains: [...createSaasDevOpsTier3Modules()],
    tier4Graphs: [...createSaasDevOpsTier4Modules()],
    crossLayerLinks: createCrossLayerLinks(),
  };
}

/** Composes the SaaS, Cloud, DevSecOps & AI Platform stack into a validated OntologySceneDocument. */
export function buildSaasDevOpsDocument(): OntologySceneDocument {
  return composeStack(buildSaasDevOpsStack()).document;
}
