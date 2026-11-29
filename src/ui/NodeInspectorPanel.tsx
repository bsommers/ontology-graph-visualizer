import { WidgetContainer, useTheme, type TransformedData } from "lumagrid";
import { sanitizeExternalUri } from "../ingest/loader";
import {
  getNodeDetail,
  type EdgeRelationKind,
  type OntologyEdge,
  type OntologySceneDocument,
  type OntologyTier,
} from "../model/ontologyGraph";

export interface NodeInspectorPanelProps {
  readonly document: OntologySceneDocument;
  readonly selectedNodeId: string | null;
  readonly onSelectNode: (nodeId: string | null) => void;
  readonly onEditNode?: (nodeId: string) => void;
}

const RELATION_GROUPS: readonly {
  readonly kind: EdgeRelationKind;
  readonly label: string;
}[] = [
  { kind: "cross-tier", label: "Cross-Tier" },
  { kind: "inter-graph", label: "Inter-Graph" },
  { kind: "intra-graph", label: "Intra-Graph" },
];

const TIER_ORDER: readonly OntologyTier[] = [1, 2, 3, 4];

function formatPropertyValue(
  value: string | number | boolean | readonly string[],
): string {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  return String(value);
}

function buildInspectorSummaryData(
  doc: OntologySceneDocument,
  nodeId: string | null,
): TransformedData {
  if (!nodeId) {
    return {
      rows: [],
      fields: [
        { key: "key", type: "string" },
        { key: "value", type: "string" },
      ],
    };
  }
  const detail = getNodeDetail(doc, nodeId);
  if (!detail) {
    return {
      rows: [],
      fields: [
        { key: "key", type: "string" },
        { key: "value", type: "string" },
      ],
    };
  }
  const rows = Object.entries(detail.node.properties ?? {}).map(
    ([key, val]) => ({
      key,
      value: formatPropertyValue(val),
    }),
  );
  return {
    rows,
    fields: [
      { key: "key", type: "string" },
      { key: "value", type: "string" },
    ],
  };
}

function renderEdgeSection(
  title: string,
  groups: Readonly<Record<EdgeRelationKind, readonly OntologyEdge[]>>,
  direction: "incoming" | "outgoing",
  nodeLabels: ReadonlyMap<string, string>,
  onSelectNode: (nodeId: string | null) => void,
  borderColor: string,
  mutedColor: string,
) {
  const totalCount =
    groups["cross-tier"].length +
    groups["inter-graph"].length +
    groups["intra-graph"].length;

  return (
    <section style={{ marginTop: "12px" }}>
      <div style={{ fontWeight: 600, fontSize: "12px", marginBottom: "6px" }}>
        {title} ({totalCount})
      </div>
      {totalCount === 0 ? (
        <div style={{ fontSize: "12px", color: mutedColor }}>None</div>
      ) : (
        RELATION_GROUPS.map(({ kind, label }) => {
          const edges = groups[kind];
          if (edges.length === 0) {
            return null;
          }
          return (
            <div key={kind} style={{ marginBottom: "8px" }}>
              <div
                style={{
                  fontSize: "11px",
                  color: mutedColor,
                  textTransform: "uppercase",
                  marginBottom: "4px",
                }}
              >
                {label} ({edges.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                {edges.map((edge) => {
                  const neighborId =
                    direction === "incoming" ? edge.source : edge.target;
                  const neighborLabel = nodeLabels.get(neighborId) ?? neighborId;
                  return (
                    <button
                      key={edge.id}
                      type="button"
                      onClick={() => onSelectNode(neighborId)}
                      style={{
                        textAlign: "left",
                        padding: "4px 8px",
                        fontSize: "12px",
                        border: `1px solid ${borderColor}`,
                        borderRadius: "4px",
                        background: "transparent",
                        color: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      {direction === "incoming"
                        ? `${neighborLabel} —[${edge.predicate}]→`
                        : `—[${edge.predicate}]→ ${neighborLabel}`}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}

/** Displays selected ontology node metadata, sanitized URI, properties, edges, and cross-tier lineage. */
export function NodeInspectorPanel({
  document,
  selectedNodeId,
  onSelectNode,
  onEditNode,
}: NodeInspectorPanelProps) {
  const theme = useTheme();
  const detail = selectedNodeId
    ? getNodeDetail(document, selectedNodeId)
    : null;
  const summaryData = buildInspectorSummaryData(document, selectedNodeId);

  const nodeLabels = new Map<string, string>();
  for (const candidate of document.nodes) {
    nodeLabels.set(candidate.id, candidate.label);
  }

  return (
    <WidgetContainer
      data={summaryData}
      title={detail ? `Node Inspector: ${detail.node.label}` : "Node Inspector"}
      width="100%"
      height="auto"
    >
      {() => {
        if (!detail) {
          return (
            <div
              style={{
                padding: theme.spacing.md,
                color: theme.text.secondary,
                fontSize: theme.typography.fontSizeSm,
              }}
            >
              Click a node in the 3D viewport to inspect properties, constraints,
              and cross-tier lineage.
            </div>
          );
        }

        const { node, graph, incoming, outgoing, tierLineage } = detail;
        const safeUri = sanitizeExternalUri(node.uri);
        const propertyEntries = Object.entries(node.properties ?? {});
        const constraints = node.constraints ?? [];

        return (
          <div
            data-testid="node-inspector-body"
            style={{
              padding: theme.spacing.md,
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              maxHeight: "520px",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "8px",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: "15px" }}>
                  {node.label}
                </div>
                <div
                  style={{
                    fontSize: "12px",
                    color: theme.text.secondary,
                    marginTop: "2px",
                  }}
                >
                  {`T${node.tier}`} · {node.kind ?? "class"} ·{" "}
                  {graph?.label ?? node.graphId}
                </div>
              </div>
              <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                {onEditNode && (
                  <button
                    type="button"
                    data-testid="inspector-edit-node"
                    onClick={() => onEditNode(node.id)}
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      border: `1px solid ${theme.surface.border}`,
                      borderRadius: "4px",
                      background: theme.surface.surface,
                      color: theme.text.primary,
                      cursor: "pointer",
                    }}
                  >
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close inspector"
                  onClick={() => onSelectNode(null)}
                  style={{
                    padding: "4px 8px",
                    fontSize: "12px",
                    border: `1px solid ${theme.surface.border}`,
                    borderRadius: "4px",
                    background: theme.surface.surface,
                    color: theme.text.primary,
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            {node.description && (
              <p
                style={{
                  margin: 0,
                  fontSize: "12px",
                  color: theme.text.primary,
                  lineHeight: 1.4,
                }}
              >
                {node.description}
              </p>
            )}

            {node.uri && (
              <div style={{ fontSize: "12px", wordBreak: "break-all" }}>
                <span style={{ color: theme.text.secondary }}>URI: </span>
                {safeUri ? (
                  <a
                    href={safeUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: theme.colors.categorical[0] }}
                  >
                    {node.uri}
                  </a>
                ) : (
                  <span data-testid="unsafe-uri-text">{node.uri}</span>
                )}
              </div>
            )}

            <section style={{ marginTop: "4px" }}>
              <div style={{ fontWeight: 600, fontSize: "12px", marginBottom: "4px" }}>
                Properties ({propertyEntries.length})
              </div>
              {propertyEntries.length === 0 ? (
                <div style={{ fontSize: "12px", color: theme.text.secondary }}>
                  No properties recorded.
                </div>
              ) : (
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "12px",
                  }}
                >
                  <tbody>
                    {propertyEntries.map(([key, value]) => (
                      <tr
                        key={key}
                        style={{
                          borderBottom: `1px solid ${theme.surface.border}`,
                        }}
                      >
                        <td
                          style={{
                            padding: "4px 6px 4px 0",
                            color: theme.text.secondary,
                            verticalAlign: "top",
                          }}
                        >
                          {key}
                        </td>
                        <td style={{ padding: "4px 0", wordBreak: "break-word" }}>
                          {formatPropertyValue(value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {constraints.length > 0 && (
              <section style={{ marginTop: "4px" }}>
                <div style={{ fontWeight: 600, fontSize: "12px", marginBottom: "4px" }}>
                  Constraints ({constraints.length})
                </div>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "12px" }}>
                  {constraints.map((constraint, index) => (
                    <li key={`${node.id}-constraint-${index}`}>{constraint}</li>
                  ))}
                </ul>
              </section>
            )}

            {renderEdgeSection(
              "Incoming Edges",
              incoming,
              "incoming",
              nodeLabels,
              onSelectNode,
              theme.surface.border,
              theme.text.secondary,
            )}

            {renderEdgeSection(
              "Outgoing Edges",
              outgoing,
              "outgoing",
              nodeLabels,
              onSelectNode,
              theme.surface.border,
              theme.text.secondary,
            )}

            <section style={{ marginTop: "8px" }}>
              <div style={{ fontWeight: 600, fontSize: "12px", marginBottom: "6px" }}>
                Cross-Tier Lineage
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {TIER_ORDER.map((tier) => {
                  const ancestors = tierLineage[tier];
                  if (ancestors.length === 0) {
                    return null;
                  }
                  return (
                    <div key={tier}>
                      <div
                        style={{
                          fontSize: "11px",
                          color: theme.text.secondary,
                          marginBottom: "4px",
                        }}
                      >
                        Tier {tier}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                        {ancestors.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelectNode(item.id)}
                            style={{
                              padding: "3px 7px",
                              fontSize: "11px",
                              border: `1px solid ${theme.surface.border}`,
                              borderRadius: "4px",
                              background: theme.surface.surface,
                              color: theme.text.primary,
                              cursor: "pointer",
                            }}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        );
      }}
    </WidgetContainer>
  );
}
