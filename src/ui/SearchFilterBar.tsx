import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
} from "react";
import { useTheme } from "lumagrid";
import { ONTOLOGY_TIERS, type OntologyTier } from "../model/ontologyGraph";
import {
  MAX_VISIBLE_SEARCH_MATCHES,
  findActiveIndex,
  getMatchWindowStart,
  isSearchFilterActive,
  searchTargetKey,
  stepMatchIndex,
  type SceneSearchFilter,
  type SceneSearchResult,
  type SearchJumpTarget,
} from "../model/searchFilter";

export interface SearchFilterBarProps {
  readonly filter: SceneSearchFilter;
  readonly result: SceneSearchResult;
  readonly predicates: readonly string[];
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly onQueryChange: (query: string) => void;
  readonly onTierChange: (tier: OntologyTier | "all") => void;
  readonly onPredicateChange: (predicate: string) => void;
  readonly onClear: () => void;
  readonly onJump: (target: SearchJumpTarget) => void;
  /** Escape in the input while no result list is open. */
  readonly onEscapeWhenClosed: () => void;
}

const ONE_LINE: CSSProperties = {
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

/** Keeps focus in the search input when a pointer presses a bar control. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Viewport header strip: live search, filters, result list and match cycling. */
export function SearchFilterBar({
  filter,
  result,
  predicates,
  inputRef,
  onQueryChange,
  onTierChange,
  onPredicateChange,
  onClear,
  onJump,
  onEscapeWhenClosed,
}: SearchFilterBarProps) {
  const theme = useTheme();
  const accent = theme.name === "light" ? "#2563eb" : theme.colors.categorical[0];
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const targets = result.jumpTargets;
  const total = targets.length;
  const active = isSearchFilterActive(filter);
  const open = active && !dismissed;
  const current = findActiveIndex(targets, activeKey);
  const windowStart = getMatchWindowStart(current, total);
  const rows = targets.slice(windowStart, windowStart + MAX_VISIBLE_SEARCH_MATCHES);
  const countText = !active
    ? ""
    : total > MAX_VISIBLE_SEARCH_MATCHES
      ? `Showing ${MAX_VISIBLE_SEARCH_MATCHES} of ${total} matches`
      : `${total} matches`;
  const clearable = active || filter.query !== "";

  // Scroll only the list itself, never the clipped viewport around it.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !row) {
      return;
    }
    const bottom = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < list.scrollTop) {
      list.scrollTop = row.offsetTop;
    } else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight;
    }
  }, [current, open]);

  const restart = () => {
    setActiveKey(null);
    setDismissed(false);
  };

  const step = (delta: 1 | -1) => {
    const next = stepMatchIndex(current, total, delta);
    const target = targets[next];
    if (target) {
      setActiveKey(searchTargetKey(target));
      onJump(target);
    }
  };

  const clear = () => {
    restart();
    onClear();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const element = event.target as HTMLElement;
    const inInput = element.tagName === "INPUT";
    if (event.key === "Enter" && inInput) {
      event.preventDefault();
      step(1);
      return;
    }
    if (event.key !== "Escape") {
      return;
    }
    if (open) {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    } else if (inInput) {
      element.blur();
      onEscapeWhenClosed();
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setDismissed(true);
    }
  };

  const controlStyle = (highlighted: boolean): CSSProperties => ({
    minWidth: 0,
    maxWidth: "100%",
    padding: "4px 8px",
    fontSize: "12px",
    fontWeight: 600,
    fontFamily: "inherit",
    borderRadius: "4px",
    border: `1px solid ${highlighted ? accent : theme.surface.border}`,
    background: theme.surface.background,
    color: theme.text.primary,
  });

  const buttonStyle = (disabled: boolean): CSSProperties => ({
    ...controlStyle(false),
    opacity: disabled ? 0.45 : 1,
    cursor: disabled ? "not-allowed" : "pointer",
  });

  return (
    <div
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      style={{
        position: "relative",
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
        ref={inputRef}
        type="text"
        data-testid="viewport-search-input"
        aria-label="Search nodes and edges"
        placeholder="Search nodes, IDs, predicates... (/ or Ctrl+K)"
        value={filter.query}
        onChange={(event) => {
          restart();
          onQueryChange(event.target.value);
        }}
        onFocus={() => {
          setInputFocused(true);
          setDismissed(false);
        }}
        onBlur={() => setInputFocused(false)}
        style={{
          ...controlStyle(inputFocused),
          flex: "1 1 200px",
          fontSize: "14px",
          fontWeight: 400,
          boxShadow: inputFocused ? `0 0 0 1px ${accent}` : "none",
        }}
      />
      <select
        data-testid="viewport-search-tier"
        aria-label="Filter by tier"
        value={String(filter.tier)}
        onChange={(event) => {
          const value = event.target.value;
          restart();
          onTierChange(value === "all" ? "all" : (Number(value) as OntologyTier));
        }}
        style={controlStyle(filter.tier !== "all")}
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
          restart();
          onPredicateChange(event.target.value);
        }}
        style={controlStyle(filter.predicate !== "all")}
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
        onMouseDown={keepFocus}
        onClick={() => step(1)}
        style={{
          ...buttonStyle(total === 0),
          border: `1px solid ${accent}`,
          background: accent,
          color: theme.text.inverse,
        }}
      >
        Jump to Match
      </button>
      <button
        type="button"
        data-testid="viewport-search-prev"
        aria-label="Previous matching result"
        disabled={total === 0}
        onMouseDown={keepFocus}
        onClick={() => step(-1)}
        style={buttonStyle(total === 0)}
      >
        {"\u2191"}
      </button>
      <button
        type="button"
        data-testid="viewport-search-next"
        aria-label="Next matching result"
        disabled={total === 0}
        onMouseDown={keepFocus}
        onClick={() => step(1)}
        style={buttonStyle(total === 0)}
      >
        {"\u2193"}
      </button>
      <button
        type="button"
        data-testid="viewport-search-clear"
        aria-label="Clear search and filters"
        disabled={!clearable}
        onMouseDown={keepFocus}
        onClick={clear}
        style={buttonStyle(!clearable)}
      >
        {"\u00d7"}
      </button>
      <span
        data-testid="viewport-search-count"
        aria-live="polite"
        style={{
          minWidth: "17ch",
          fontSize: "12px",
          fontWeight: 600,
          color: theme.text.primary,
        }}
      >
        {countText}
      </span>

      {open && (
        <div
          ref={listRef}
          data-testid="viewport-search-results"
          style={{
            position: "absolute",
            top: "100%",
            right: 0,
            width: "min(320px, 40%)",
            zIndex: 4,
            maxHeight: "min(320px, 50vh)",
            overflowY: "auto",
            background: theme.surface.surface,
            borderBottom: `1px solid ${theme.surface.border}`,
            borderLeft: `1px solid ${theme.surface.border}`,
          }}
        >
          {total === 0 ? (
            <div
              data-testid="viewport-search-empty"
              style={{ padding: "48px 16px", textAlign: "center", color: theme.text.primary }}
            >
              <div style={{ fontSize: "16px", fontWeight: 600 }}>No matching nodes or edges</div>
              <p style={{ margin: "8px 0", fontSize: "14px", fontWeight: 400 }}>
                No nodes or edges match the current query or tier/predicate filters. Clear search
                filters or enter another label, ID, or predicate.
              </p>
              <button type="button" onMouseDown={keepFocus} onClick={clear} style={controlStyle(true)}>
                Clear search and filters
              </button>
            </div>
          ) : (
            rows.map((target, offset) => {
              const index = windowStart + offset;
              const selected = index === current;
              return (
                <button
                  key={searchTargetKey(target)}
                  type="button"
                  data-testid="viewport-search-result"
                  data-node-id={target.nodeId}
                  aria-current={selected ? "true" : undefined}
                  title={`${target.label} (${target.id})`}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setActiveKey(searchTargetKey(target));
                    onJump(target);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    width: "100%",
                    padding: "8px 16px",
                    fontSize: "12px",
                    fontFamily: "inherit",
                    textAlign: "left",
                    cursor: "pointer",
                    borderStyle: "solid",
                    borderWidth: "1px 1px 1px 3px",
                    borderColor: selected ? accent : "transparent",
                    background: "transparent",
                    color: theme.text.primary,
                  }}
                >
                  <span style={{ flexShrink: 0, fontWeight: 600 }}>{`T${target.tier}`}</span>
                  <span style={{ ...ONE_LINE, fontWeight: 600 }}>{target.label}</span>
                  <span style={{ ...ONE_LINE, fontFamily: "monospace" }}>{target.id}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
