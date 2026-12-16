import { useState, type KeyboardEvent } from "react";
import { useTheme } from "lumagrid";
import { ONTOLOGY_TIERS, type OntologyTier } from "../model/ontologyGraph";
import type {
  SceneSearchFilter,
  SceneSearchResult,
  SearchJumpTarget,
} from "../model/searchFilter";

export interface SearchFilterBarProps {
  readonly filter: SceneSearchFilter;
  readonly result: SceneSearchResult;
  readonly predicates: readonly string[];
  readonly onQueryChange: (query: string) => void;
  readonly onTierChange: (tier: OntologyTier | "all") => void;
  readonly onPredicateChange: (predicate: string) => void;
  readonly onJump: (target: SearchJumpTarget) => void;
}

/** Viewport header strip: live search over nodes and edges with jump-to-match. */
export function SearchFilterBar({
  filter,
  result,
  predicates,
  onQueryChange,
  onTierChange,
  onPredicateChange,
  onJump,
}: SearchFilterBarProps) {
  const theme = useTheme();
  const accent = theme.name === "light" ? "#2563eb" : theme.colors.categorical[0];
  const [activeIndex, setActiveIndex] = useState(-1);
  const [inputFocused, setInputFocused] = useState(false);
  const total = result.jumpTargets.length;

  const selectStyle = (active: boolean) =>
    ({
      minWidth: 0,
      maxWidth: "100%",
      padding: "4px 8px",
      fontSize: "12px",
      fontWeight: 600,
      fontFamily: "inherit",
      borderRadius: "4px",
      border: `1px solid ${active ? accent : theme.surface.border}`,
      background: theme.surface.background,
      color: theme.text.primary,
    }) as const;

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
        onFocus={() => setInputFocused(true)}
        onBlur={() => setInputFocused(false)}
        style={{
          flex: "1 1 200px",
          minWidth: 0,
          padding: "4px 8px",
          fontSize: "14px",
          fontWeight: 400,
          fontFamily: "inherit",
          borderRadius: "4px",
          border: `1px solid ${inputFocused ? accent : theme.surface.border}`,
          boxShadow: inputFocused ? `0 0 0 1px ${accent}` : "none",
          background: theme.surface.background,
          color: theme.text.primary,
        }}
      />
      <select
        data-testid="viewport-search-tier"
        aria-label="Filter by tier"
        value={String(filter.tier)}
        onChange={(event) => {
          const value = event.target.value;
          setActiveIndex(-1);
          onTierChange(value === "all" ? "all" : (Number(value) as OntologyTier));
        }}
        style={selectStyle(filter.tier !== "all")}
      >
        <option value="all">All Tiers</option>
        {ONTOLOGY_TIERS.map((spec) => (
          <option key={spec.tier} value={String(spec.tier)}>
            {spec.label}
          </option>
        ))}
      </select>
      <select
        data-testid="viewport-search-predicate"
        aria-label="Filter by predicate"
        value={filter.predicate}
        onChange={(event) => {
          setActiveIndex(-1);
          onPredicateChange(event.target.value);
        }}
        style={selectStyle(filter.predicate !== "all")}
      >
        <option value="all">All Predicates</option>
        {predicates.map((predicate) => (
          <option key={predicate} value={predicate}>
            {predicate}
          </option>
        ))}
      </select>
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
