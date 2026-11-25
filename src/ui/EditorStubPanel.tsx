import { WidgetContainer, useTheme, type TransformedData } from "lumagrid";
import type { OntologySceneDocument } from "../model/ontologyGraph";
import type { OntologyStackState } from "../model/stackComposer";

export interface EditorStubPanelProps {
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly selectedNodeId: string | null;
}

/** Placeholder stub for the upcoming interactive ontology & graph editor. */
export function EditorStubPanel({
  stack,
  document,
  selectedNodeId,
}: EditorStubPanelProps) {
  const theme = useTheme();
  const selectedNode =
    selectedNodeId !== null
      ? document.nodes.find((n) => n.id === selectedNodeId) ?? null
      : null;

  const stubData: TransformedData = {
    rows: [
      {
        stackId: stack.id,
        nodes: document.nodes.length,
        edges: document.edges.length,
      },
    ],
    fields: [
      { key: "stackId", type: "string" },
      { key: "nodes", type: "number" },
      { key: "edges", type: "number" },
    ],
  };

  const disabledBtnStyle = {
    padding: "5px 8px",
    fontSize: "11px",
    fontWeight: 600,
    borderRadius: "4px",
    border: `1px dashed ${theme.surface.border}`,
    background: "transparent",
    color: theme.text.disabled,
    cursor: "not-allowed",
  };

  return (
    <WidgetContainer
      data={stubData}
      title="Ontology & Graph Editor (Stub)"
      width="100%"
      height="auto"
    >
      {() => (
        <div
          data-testid="editor-stub-panel"
          style={{
            padding: theme.spacing.sm,
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            fontSize: theme.typography.fontSizeSm,
          }}
        >
          <div style={{ color: theme.text.secondary, lineHeight: 1.45 }}>
            Editor stub — interactive class/axiom/SHACL and visual graph editing
            will live here once the authoring workflow is designed.
          </div>

          <div
            style={{
              padding: "8px",
              borderRadius: "6px",
              border: `1px solid ${theme.surface.border}`,
              background: theme.surface.background,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <div>
              <strong>Active Stack:</strong> {stack.title}
            </div>
            <div>
              <strong>Scope:</strong> {document.graphs.length} graphs ·{" "}
              {document.nodes.length} nodes · {document.edges.length} edges
            </div>
            <div>
              <strong>Selection:</strong>{" "}
              {selectedNode ? `${selectedNode.label} (${selectedNode.id})` : "None"}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <button type="button" disabled style={disabledBtnStyle}>
              Edit Selected Node Properties (Stub)
            </button>
            <button type="button" disabled style={disabledBtnStyle}>
              Edit Domain OWL / SHACL Rules (Stub)
            </button>
            <button type="button" disabled style={disabledBtnStyle}>
              Inline Turtle / JSON-IR Source Editor (Stub)
            </button>
          </div>
        </div>
      )}
    </WidgetContainer>
  );
}
