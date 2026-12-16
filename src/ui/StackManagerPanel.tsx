import { useState, type ChangeEvent, type FormEvent } from "react";
import { WidgetContainer, useTheme, type TransformedData } from "lumagrid";
import { DEFAULT_INGEST_LIMITS } from "../ingest/loader";
import { parseOntologyModule } from "../ingest/moduleLoader";
import {
  ONTOLOGY_STACK_PRESETS,
  TIER1_FOUNDATION_CATALOG,
  TIER2_MIDDLE_CATALOG,
  TIER3_DOMAIN_CATALOG,
} from "../ingest/ontologyCatalog";
import {
  dumpStack,
  loadStackFromString,
  saveStackToJson,
  type StackDumpFormat,
} from "../ingest/stackIo";
import type {
  NodeKind,
  OntologyEdge,
  OntologySceneDocument,
  OntologyTier,
} from "../model/ontologyGraph";
import type {
  AddKnowledgeGraphNodeInput,
  CreateKnowledgeGraphInput,
  LinkStackNodesInput,
  OntologyLayerModule,
  OntologyStackState,
} from "../model/stackComposer";

export interface StackManagerPanelProps {
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly prunedEdgeCount: number;
  readonly onSwapFoundation: (
    module: OntologyLayerModule,
    bridgeLinks?: readonly OntologyEdge[],
  ) => void;
  readonly onLoadTierModule: (
    tier: 2 | 3 | 4,
    module: OntologyLayerModule,
    mode: "append" | "replace",
    externalLinks?: readonly OntologyEdge[],
  ) => void;
  readonly onRemoveTierModule: (tier: 2 | 3 | 4, moduleId: string) => void;
  readonly onReorderTierModule: (
    tier: 2 | 3 | 4,
    moduleId: string,
    direction: "up" | "down",
  ) => void;
  readonly onCreateKnowledgeGraph: (input: CreateKnowledgeGraphInput) => void;
  readonly onAddKnowledgeGraphNode: (input: AddKnowledgeGraphNodeInput) => void;
  readonly onLinkNodes: (input: LinkStackNodesInput) => void;
  readonly onLoadStack: (stack: OntologyStackState) => void;
  readonly onResetDefaultStack: () => void;
  readonly onError: (message: string) => void;
}

const NODE_KINDS: readonly NodeKind[] = [
  "instance",
  "event",
  "class",
  "property",
  "shape",
];

function buildStackSummaryData(stack: OntologyStackState): TransformedData {
  return {
    rows: [
      { tier: "Tier 1", count: 1 },
      { tier: "Tier 2", count: stack.tier2Middle.length },
      { tier: "Tier 3", count: stack.tier3Domains.length },
      { tier: "Tier 4", count: stack.tier4Graphs.length },
    ],
    fields: [
      { key: "tier", type: "string" },
      { key: "count", type: "number" },
    ],
  };
}

/** Interactive panel for swapping Middle/Domain/Foundation ontologies and creating/linking Tier 4 KGs. */
export function StackManagerPanel({
  stack,
  document,
  prunedEdgeCount,
  onSwapFoundation,
  onLoadTierModule,
  onRemoveTierModule,
  onReorderTierModule,
  onCreateKnowledgeGraph,
  onAddKnowledgeGraphNode,
  onLinkNodes,
  onLoadStack,
  onResetDefaultStack,
  onError,
}: StackManagerPanelProps) {
  const theme = useTheme();
  const [tier2Mode, setTier2Mode] = useState<"append" | "replace">("append");
  const [tier3Mode, setTier3Mode] = useState<"append" | "replace">("append");

  const [dumpVisible, setDumpVisible] = useState(false);
  const [dumpFormat, setDumpFormat] = useState<StackDumpFormat>("stack-json");
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const [kgLabel, setKgLabel] = useState("");
  const [kgDomain, setKgDomain] = useState("");

  const [nodeGraphId, setNodeGraphId] = useState(stack.tier4Graphs[0]?.id ?? "");
  const [nodeLabel, setNodeLabel] = useState("");
  const [nodeKind, setNodeKind] = useState<NodeKind>("instance");
  const [nodeTypeTarget, setNodeTypeTarget] = useState("");

  const [linkSource, setLinkSource] = useState(document.nodes[0]?.id ?? "");
  const [linkTarget, setLinkTarget] = useState(document.nodes[1]?.id ?? "");
  const [linkPredicate, setLinkPredicate] = useState("rdfs:seeAlso");

  const summaryData = buildStackSummaryData(stack);
  const classNodes = document.nodes.filter(
    (n) => n.tier === 2 || n.tier === 3 || n.kind === "class",
  );

  const inputStyle = {
    width: "100%",
    boxSizing: "border-box" as const,
    padding: "4px 6px",
    fontSize: "12px",
    borderRadius: "4px",
    border: `1px solid ${theme.surface.border}`,
    background: theme.surface.background,
    color: theme.text.primary,
  };

  const buttonStyle = {
    padding: "4px 8px",
    fontSize: "11px",
    fontWeight: 600,
    borderRadius: "4px",
    border: `1px solid ${theme.surface.border}`,
    background: "transparent",
    color: theme.text.primary,
    cursor: "pointer",
  };

  const handleModuleUpload = async (
    tier: OntologyTier,
    mode: "append" | "replace",
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > DEFAULT_INGEST_LIMITS.maxPayloadBytes) {
      onError(
        `Payload size ${file.size} bytes exceeds limit ${DEFAULT_INGEST_LIMITS.maxPayloadBytes} bytes.`,
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseOntologyModule(text, tier, {
        moduleName: file.name.replace(/\.(ttl|json)$/i, ""),
      });
      if (!parsed.ok) {
        onError(parsed.error);
        return;
      }
      if (tier === 1) {
        onSwapFoundation(parsed.value.module, parsed.value.externalLinks);
      } else {
        onLoadTierModule(
          tier,
          parsed.value.module,
          mode,
          parsed.value.externalLinks,
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load ontology module.");
    }
  };

  const handleCreateKgSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (kgLabel.trim().length === 0) {
      onError("Enter a Knowledge Graph name.");
      return;
    }
    onCreateKnowledgeGraph({
      label: kgLabel.trim(),
      domain: kgDomain.trim() || undefined,
    });
    setKgLabel("");
    setKgDomain("");
  };

  const handleAddNodeSubmit = (event: FormEvent) => {
    event.preventDefault();
    const targetGraph = nodeGraphId || stack.tier4Graphs[0]?.id || "";
    if (!targetGraph) {
      onError("Create or load a Tier 4 Knowledge Graph first.");
      return;
    }
    if (nodeLabel.trim().length === 0) {
      onError("Enter a node label.");
      return;
    }
    onAddKnowledgeGraphNode({
      graphId: targetGraph,
      label: nodeLabel.trim(),
      kind: nodeKind,
      typeTargetId: nodeTypeTarget || undefined,
    });
    setNodeLabel("");
  };

  const handleLinkSubmit = (event: FormEvent) => {
    event.preventDefault();
    const src = linkSource || document.nodes[0]?.id || "";
    const dst = linkTarget || document.nodes[1]?.id || "";
    if (!src || !dst) {
      onError("Select both source and target nodes to link.");
      return;
    }
    onLinkNodes({
      source: src,
      target: dst,
      predicate: linkPredicate.trim() || "rdfs:seeAlso",
    });
  };

  const triggerDownload = (content: string, filename: string, mimeType: string) => {
    if (typeof window === "undefined" || typeof Blob === "undefined") {
      return;
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadStackUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > DEFAULT_INGEST_LIMITS.maxPayloadBytes) {
      onError(
        `Payload size ${file.size} bytes exceeds limit ${DEFAULT_INGEST_LIMITS.maxPayloadBytes} bytes.`,
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = loadStackFromString(text);
      if (!parsed.ok) {
        onError(parsed.error);
        return;
      }
      onLoadStack(parsed.value);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load stack file.");
    }
  };

  const handleSaveStack = () => {
    triggerDownload(
      saveStackToJson(stack),
      `${stack.id || "ontology-stack"}.stack.json`,
      "application/json",
    );
  };

  const dumpContent = dumpVisible ? dumpStack(stack, dumpFormat) : "";

  const handleCopyDump = async () => {
    if (!dumpContent || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(dumpContent);
      setCopyFeedback("Copied");
    } catch {
      setCopyFeedback("Copy unavailable");
    }
  };

  const handleDownloadDump = () => {
    if (!dumpContent) {
      return;
    }
    const ext =
      dumpFormat === "turtle"
        ? "ttl"
        : dumpFormat === "summary"
          ? "txt"
          : "json";
    const mime =
      dumpFormat === "turtle"
        ? "text/turtle"
        : dumpFormat === "summary"
          ? "text/plain"
          : "application/json";
    triggerDownload(dumpContent, `${stack.id || "ontology-stack"}.${ext}`, mime);
  };

  return (
    <WidgetContainer
      data={summaryData}
      title="Ontology Stack & KGs"
      width="100%"
      height="auto"
    >
      {() => (
        <div
          data-testid="stack-manager-panel"
          style={{
            padding: theme.spacing.sm,
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            fontSize: theme.typography.fontSizeSm,
          }}
        >
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <label style={{ ...buttonStyle, display: "inline-block" }}>
              Load Stack
              <input
                type="file"
                accept=".json,.ttl,application/json,text/turtle"
                onChange={handleLoadStackUpload}
                style={{ display: "none" }}
              />
            </label>
            <button type="button" style={buttonStyle} onClick={handleSaveStack}>
              Save Stack
            </button>
            <button
              type="button"
              style={buttonStyle}
              aria-pressed={dumpVisible}
              onClick={() => {
                setDumpVisible(!dumpVisible);
                setCopyFeedback(null);
              }}
            >
              Dump Stack
            </button>
            <button type="button" style={buttonStyle} onClick={onResetDefaultStack}>
              Reset Default Stack
            </button>
            {ONTOLOGY_STACK_PRESETS.filter((p) => p.id !== "hospitality-4tier").map(
              (preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`load-preset-${preset.id}`}
                  title={preset.description}
                  style={buttonStyle}
                  onClick={() => onLoadStack(preset.buildStack())}
                >
                  Load {preset.label}
                </button>
              ),
            )}
          </div>

          {dumpVisible && (
            <section
              data-testid="stack-dump-preview"
              style={{
                border: `1px solid ${theme.surface.border}`,
                borderRadius: "6px",
                padding: "8px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
                <select
                  aria-label="Dump format"
                  value={dumpFormat}
                  onChange={(e) => {
                    setDumpFormat(e.target.value as StackDumpFormat);
                    setCopyFeedback(null);
                  }}
                  style={{ ...inputStyle, width: "auto" }}
                >
                  <option value="stack-json">Stack Bundle (.stack.json)</option>
                  <option value="scene-ir">Composed Scene IR (.json)</option>
                  <option value="turtle">Turtle (.ttl)</option>
                  <option value="summary">Text Summary (.txt)</option>
                </select>
                <button type="button" style={buttonStyle} onClick={handleCopyDump}>
                  Copy
                </button>
                <button type="button" style={buttonStyle} onClick={handleDownloadDump}>
                  Download
                </button>
                {copyFeedback && (
                  <span style={{ fontSize: "11px", color: theme.text.secondary }}>
                    {copyFeedback}
                  </span>
                )}
              </div>
              <textarea
                readOnly
                aria-label="Stack dump output"
                value={dumpContent}
                rows={8}
                style={{
                  ...inputStyle,
                  fontFamily: "monospace",
                  fontSize: "11px",
                  resize: "vertical",
                }}
              />
            </section>
          )}

          {prunedEdgeCount > 0 && (
            <div style={{ fontSize: "11px", color: theme.text.secondary }}>
              Pruned {prunedEdgeCount} dangling cross-layer edge(s) after layer swap.
            </div>
          )}

          {/* Tier 2: Middle-Tier Ontologies */}
          <section style={{ borderTop: `1px solid ${theme.surface.border}`, paddingTop: "8px" }}>
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>
              Tier 2 — Middle-Tier Ontologies ({stack.tier2Middle.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "6px" }}>
              {stack.tier2Middle.map((mod) => (
                <div
                  key={mod.id}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}
                >
                  <span>
                    {mod.name} ({mod.nodes.length})
                  </span>
                  <button
                    type="button"
                    style={buttonStyle}
                    onClick={() => onRemoveTierModule(2, mod.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "6px" }}>
              <button
                type="button"
                style={buttonStyle}
                aria-pressed={tier2Mode === "append"}
                onClick={() => setTier2Mode(tier2Mode === "append" ? "replace" : "append")}
              >
                Mode: {tier2Mode}
              </button>
              {TIER2_MIDDLE_CATALOG.map((entry) => (
                <button
                  key={entry.module.id}
                  type="button"
                  style={buttonStyle}
                  onClick={() =>
                    onLoadTierModule(2, entry.module, tier2Mode, entry.bridgeLinks)
                  }
                >
                  + {entry.module.name.split(" ")[0]}
                </button>
              ))}
            </div>
            <label style={{ ...buttonStyle, display: "inline-block" }}>
              Load Tier 2 (.ttl / .json)
              <input
                type="file"
                accept=".ttl,.json,text/turtle,application/json"
                onChange={(e) => handleModuleUpload(2, tier2Mode, e)}
                style={{ display: "none" }}
              />
            </label>
          </section>

          {/* Tier 3: Domain Ontologies */}
          <section style={{ borderTop: `1px solid ${theme.surface.border}`, paddingTop: "8px" }}>
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>
              Tier 3 — Domain Ontologies ({stack.tier3Domains.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "6px" }}>
              {stack.tier3Domains.map((mod) => (
                <div
                  key={mod.id}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}
                >
                  <span>
                    {mod.name} ({mod.nodes.length})
                  </span>
                  <button
                    type="button"
                    style={buttonStyle}
                    onClick={() => onRemoveTierModule(3, mod.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "6px" }}>
              <button
                type="button"
                style={buttonStyle}
                aria-pressed={tier3Mode === "append"}
                onClick={() => setTier3Mode(tier3Mode === "append" ? "replace" : "append")}
              >
                Mode: {tier3Mode}
              </button>
              {TIER3_DOMAIN_CATALOG.map((entry) => (
                <button
                  key={entry.module.id}
                  type="button"
                  style={buttonStyle}
                  onClick={() =>
                    onLoadTierModule(3, entry.module, tier3Mode, entry.bridgeLinks)
                  }
                >
                  + {entry.module.name.split(" ")[0]}
                </button>
              ))}
            </div>
            <label style={{ ...buttonStyle, display: "inline-block" }}>
              Load Tier 3 (.ttl / .json)
              <input
                type="file"
                accept=".ttl,.json,text/turtle,application/json"
                onChange={(e) => handleModuleUpload(3, tier3Mode, e)}
                style={{ display: "none" }}
              />
            </label>
          </section>

          {/* Tier 4: Knowledge Graphs (Load, Create & Link) */}
          <section style={{ borderTop: `1px solid ${theme.surface.border}`, paddingTop: "8px" }}>
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>
              Tier 4 — Knowledge Graphs ({stack.tier4Graphs.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "6px" }}>
              {stack.tier4Graphs.map((mod) => (
                <div
                  key={mod.id}
                  data-testid="tier4-module-row"
                  data-module-id={mod.id}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}
                >
                  <span>
                    {mod.name} ({mod.nodes.length})
                  </span>
                  <button
                    type="button"
                    data-testid={`module-move-up-${mod.id}`}
                    aria-label={`Move ${mod.name || mod.id} up in Tier 4`}
                    style={buttonStyle}
                    onClick={() => onReorderTierModule(4, mod.id, "up")}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    data-testid={`module-move-down-${mod.id}`}
                    aria-label={`Move ${mod.name || mod.id} down in Tier 4`}
                    style={buttonStyle}
                    onClick={() => onReorderTierModule(4, mod.id, "down")}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    style={buttonStyle}
                    onClick={() => onRemoveTierModule(4, mod.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <label style={{ ...buttonStyle, display: "inline-block", marginBottom: "8px" }}>
              Load KG (.ttl / .json)
              <input
                type="file"
                accept=".ttl,.json,text/turtle,application/json"
                onChange={(e) => handleModuleUpload(4, "append", e)}
                style={{ display: "none" }}
              />
            </label>

            <form
              onSubmit={handleCreateKgSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "8px" }}
            >
              <div style={{ fontWeight: 600 }}>New Knowledge Graph</div>
              <input
                type="text"
                aria-label="New knowledge graph label"
                placeholder="Graph name (e.g. Guest Loyalty KG)"
                value={kgLabel}
                onChange={(e) => setKgLabel(e.target.value)}
                style={inputStyle}
              />
              <input
                type="text"
                aria-label="New knowledge graph domain"
                placeholder="Domain tag (optional)"
                value={kgDomain}
                onChange={(e) => setKgDomain(e.target.value)}
                style={inputStyle}
              />
              <button type="submit" style={buttonStyle}>
                + Create Knowledge Graph
              </button>
            </form>

            <form
              onSubmit={handleAddNodeSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "8px" }}
            >
              <div style={{ fontWeight: 600 }}>Add Node to KG</div>
              <select
                aria-label="Target knowledge graph"
                value={nodeGraphId || stack.tier4Graphs[0]?.id || ""}
                onChange={(e) => setNodeGraphId(e.target.value)}
                style={inputStyle}
              >
                {stack.tier4Graphs.map((kg) => (
                  <option key={kg.id} value={kg.id}>
                    {kg.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="New node label"
                placeholder="Node label (e.g. Sensor_205)"
                value={nodeLabel}
                onChange={(e) => setNodeLabel(e.target.value)}
                style={inputStyle}
              />
              <div style={{ display: "flex", gap: "4px" }}>
                <select
                  aria-label="New node kind"
                  value={nodeKind}
                  onChange={(e) => setNodeKind(e.target.value as NodeKind)}
                  style={inputStyle}
                >
                  {NODE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Instance of class"
                  value={nodeTypeTarget}
                  onChange={(e) => setNodeTypeTarget(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">(optional rdf:type)</option>
                  {classNodes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      T{cls.tier}: {cls.label}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" style={buttonStyle}>
                + Add Node
              </button>
            </form>

            <form
              onSubmit={handleLinkSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "4px" }}
            >
              <div style={{ fontWeight: 600 }}>Link Nodes / Graphs</div>
              <select
                aria-label="Link source node"
                value={linkSource || document.nodes[0]?.id || ""}
                onChange={(e) => setLinkSource(e.target.value)}
                style={inputStyle}
              >
                {document.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    T{n.tier} · {n.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Link predicate"
                placeholder="Predicate (e.g. rdf:type, owl:sameAs)"
                value={linkPredicate}
                onChange={(e) => setLinkPredicate(e.target.value)}
                style={inputStyle}
              />
              <select
                aria-label="Link target node"
                value={linkTarget || document.nodes[1]?.id || ""}
                onChange={(e) => setLinkTarget(e.target.value)}
                style={inputStyle}
              >
                {document.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    T{n.tier} · {n.label}
                  </option>
                ))}
              </select>
              <button type="submit" style={buttonStyle}>
                + Link Nodes
              </button>
            </form>
          </section>

          {/* Advanced: Tier 1 Upper Foundation (infrequent swap) */}
          <details style={{ borderTop: `1px solid ${theme.surface.border}`, paddingTop: "8px" }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>
              Advanced: Tier 1 Upper Foundation ({stack.tier1Foundation.name})
            </summary>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "6px" }}>
              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                {TIER1_FOUNDATION_CATALOG.map((entry) => (
                  <button
                    key={entry.module.id}
                    type="button"
                    style={buttonStyle}
                    aria-pressed={stack.tier1Foundation.id === entry.module.id}
                    onClick={() => onSwapFoundation(entry.module, entry.bridgeLinks)}
                  >
                    Use {entry.module.name}
                  </button>
                ))}
              </div>
              <label style={{ ...buttonStyle, display: "inline-block" }}>
                Swap Tier 1 Foundation (.ttl / .json)
                <input
                  type="file"
                  accept=".ttl,.json,text/turtle,application/json"
                  onChange={(e) => handleModuleUpload(1, "replace", e)}
                  style={{ display: "none" }}
                />
              </label>
            </div>
          </details>
        </div>
      )}
    </WidgetContainer>
  );
}
