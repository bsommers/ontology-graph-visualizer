import type { OntologyTier } from "../model/ontologyGraph";
import type { SearchJumpTarget } from "../model/searchFilter";

/** What a search jump needs from the shell; the renderer link is injected so the order is testable. */
export interface SearchJumpDeps {
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly toggleTier: (tier: OntologyTier) => void;
  readonly selectNode: (nodeId: string) => void;
  /** Forwards to the live renderer; the result is ignored (a missing node is not an error). */
  readonly focusNode: (nodeId: string) => unknown;
}

/** Reveals hidden tiers, selects the target node, then moves the camera to it, in that order. */
export function jumpToSearchTarget(target: SearchJumpTarget, deps: SearchJumpDeps): void {
  for (const tier of target.revealTiers) {
    if (!deps.visibleTiers[tier]) {
      deps.toggleTier(tier);
    }
  }
  deps.selectNode(target.nodeId);
  deps.focusNode(target.nodeId);
}
