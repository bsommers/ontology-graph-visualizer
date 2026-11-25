import { WidgetContainer, useTheme, type AnyTransform } from "lumagrid";
import {
  aggregate,
  groupBy,
  type TransformedData,
} from "lumagrid/transforms";
import {
  ONTOLOGY_TIERS,
  type OntologySceneDocument,
  type OntologyTier,
} from "../model/ontologyGraph";

export interface TierAnalyticsPanelProps {
  readonly document: OntologySceneDocument;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly onToggleTier: (tier: OntologyTier) => void;
}

const TIER_GROUP_TRANSFORM = groupBy("tier", "count");

const TIER_GROUP_TRANSFORMS: AnyTransform[] = [
  {
    name: "groupBy",
    transform(data: TransformedData): TransformedData {
      return TIER_GROUP_TRANSFORM.transform(data);
    },
  },
];

const SUBGRAPH_TRANSFORMS: AnyTransform[] = [
  {
    name: "aggregate",
    transform(data: TransformedData): TransformedData {
      return aggregate.transform(data, {
        groupBy: ["tier", "graphId", "graphLabel"],
        aggregations: { count: "sum" },
      });
    },
  },
];

/** Converts an OntologySceneDocument into tabular TransformedData for lumagrid transforms. */
export function buildTierAnalyticsData(
  doc: OntologySceneDocument,
): TransformedData {
  const graphLabels = new Map<string, string>();
  for (const graph of doc.graphs) {
    graphLabels.set(graph.id, graph.label);
  }

  const rows = doc.nodes.map((node) => ({
    nodeId: node.id,
    tier: `T${node.tier}`,
    tierNumber: node.tier,
    graphId: node.graphId,
    graphLabel: graphLabels.get(node.graphId) ?? node.graphId,
    count: 1,
  }));

  return {
    rows,
    fields: [
      { key: "nodeId", type: "string", label: "Node" },
      { key: "tier", type: "string", label: "Tier" },
      { key: "tierNumber", type: "number", label: "Tier #" },
      { key: "graphId", type: "string", label: "Subgraph ID" },
      { key: "graphLabel", type: "string", label: "Subgraph" },
      { key: "count", type: "number", label: "Count" },
    ],
  };
}

/** Renders interactive tier visibility chips and lumagrid-aggregated tier/subgraph counts. */
export function TierAnalyticsPanel({
  document,
  visibleTiers,
  onToggleTier,
}: TierAnalyticsPanelProps) {
  const theme = useTheme();
  const analyticsData = buildTierAnalyticsData(document);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div
        role="group"
        aria-label="Tier visibility filters"
        style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
      >
        {ONTOLOGY_TIERS.map(({ tier, label }) => {
          const active = visibleTiers[tier];
          const accent =
            theme.colors.categorical[(tier - 1) % theme.colors.categorical.length];
          return (
            <button
              key={tier}
              type="button"
              title={label}
              aria-pressed={active}
              onClick={() => onToggleTier(tier)}
              style={{
                padding: "4px 10px",
                fontSize: "12px",
                fontWeight: 600,
                borderRadius: "999px",
                border: `1px solid ${active ? accent : theme.surface.border}`,
                background: active ? theme.surface.surface : "transparent",
                color: active ? theme.text.primary : theme.text.secondary,
                cursor: "pointer",
              }}
            >
              {`T${tier}`}
            </button>
          );
        })}
      </div>

      <WidgetContainer
        data={analyticsData}
        transforms={TIER_GROUP_TRANSFORMS}
        title="Tier Distribution"
        width="100%"
        height="auto"
      >
        {(transformed) => (
          <div
            data-testid="tier-counts-list"
            style={{
              padding: theme.spacing.sm,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              fontSize: theme.typography.fontSizeSm,
            }}
          >
            {transformed.rows.map((row) => {
              const tierKey = String(row.tier);
              const tierLabel =
                ONTOLOGY_TIERS.find((spec) => `T${spec.tier}` === tierKey)?.label ??
                tierKey;
              return (
                <div
                  key={tierKey}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <span>{tierLabel}</span>
                  <strong>{String(row.count ?? 0)}</strong>
                </div>
              );
            })}
          </div>
        )}
      </WidgetContainer>

      <WidgetContainer
        data={analyticsData}
        transforms={SUBGRAPH_TRANSFORMS}
        title="Subgraph Breakdown"
        width="100%"
        height="auto"
      >
        {(transformed) => (
          <div
            data-testid="subgraph-counts-list"
            style={{
              padding: theme.spacing.sm,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              fontSize: theme.typography.fontSizeSm,
            }}
          >
            {transformed.rows.map((row) => (
              <div
                key={`${String(row.tier)}-${String(row.graphId)}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span>
                  {String(row.tier)} · {String(row.graphLabel ?? row.graphId)}
                </span>
                <strong>{String(row.count ?? 0)}</strong>
              </div>
            ))}
          </div>
        )}
      </WidgetContainer>
    </div>
  );
}
