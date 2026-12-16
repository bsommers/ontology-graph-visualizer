import { useState, type KeyboardEvent } from "react";
import { useTheme } from "lumagrid";
import type {
  SceneSearchFilter,
  SceneSearchResult,
  SearchJumpTarget,
} from "../model/searchFilter";

export interface SearchFilterBarProps {
  readonly filter: SceneSearchFilter;
  readonly result: SceneSearchResult;
  readonly onQueryChange: (query: string) => void;
  readonly onJump: (target: SearchJumpTarget) => void;
}

/** Viewport header strip: live search over nodes and edges with jump-to-match. */
export function SearchFilterBar({
  filter,
  result,
  onQueryChange,
  onJump,
}: SearchFilterBarProps) {
  const theme = useTheme();
  const accent = theme.name === "light" ? "#2563eb" : theme.colors.categorical[0];
  const [activeIndex, setActiveIndex] = useState(-1);
  const total = result.jumpTargets.length;

  const jumpToNext = () => {
    if (total === 0) {
      return;
    }
    const next = (activeIndex + 1) % total;
    setActiveIndex(next);
    onJump(result.jumpTargets[next]);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      jumpToNext();
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "8px",
        padding: "8px 16px",
        background: theme.surface.surface,
        borderBottom: `1px solid ${theme.surface.border}`,
      }}
    >
      <input
        type="text"
        data-testid="viewport-search-input"
        aria-label="Search nodes and edges"
        placeholder="Search nodes, IDs, predicates... (/ or Ctrl+K)"
        value={filter.query}
        onChange={(event) => {
          setActiveIndex(-1);
          onQueryChange(event.target.value);
        }}
        onKeyDown={handleInputKeyDown}
        style={{
          flex: "1 1 200px",
          minWidth: 0,
          padding: "4px 8px",
          fontSize: "14px",
          fontWeight: 400,
          fontFamily: "inherit",
          borderRadius: "4px",
          border: `1px solid ${theme.surface.border}`,
          background: theme.surface.background,
          color: theme.text.primary,
        }}
      />
      <button
        type="button"
        data-testid="viewport-search-jump"
        disabled={total === 0}
        onClick={jumpToNext}
        style={{
          padding: "4px 8px",
          fontSize: "12px",
          fontWeight: 600,
          borderRadius: "4px",
          border: `1px solid ${accent}`,
          background: accent,
          color: theme.text.inverse,
          opacity: total === 0 ? 0.45 : 1,
          cursor: total === 0 ? "not-allowed" : "pointer",
        }}
      >
        Jump to Match
      </button>
    </div>
  );
}
