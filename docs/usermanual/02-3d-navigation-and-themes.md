# Chapter 2: 3D Navigation, Crown/Roots Flip & Themes

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Crown vs. Roots Axis Inversion](#crown-vs-roots-axis-inversion)
- [360° Quaternion Camera Controls](#360-quaternion-camera-controls)
- [Search and Filter Bar](#search-and-filter-bar)
- [Themes, Backdrops, Cloud Shapes & Soft-Cloud Shaders](#themes-backdrops-cloud-shapes--soft-cloud-shaders)

## Crown vs. Roots Axis Inversion

Press **`F`** (or click **`Tier 4: Roots (F)`** / **`Tier 4: Crown (F)`** in the header) to invert the vertical tree axis over `450 ms` (`FLIP_ANIMATION_DURATION_MS`, or `0 ms` when `Reduced Motion` is enabled):

- **`tier4-roots` (Default):** `Tier 1 (BFO)` at top (`+1.5s`), `Tier 4 (Knowledge Graphs)` at base (`-1.5s`).
- **`tier4-crown`:** `Tier 4` rises to the canopy (`+1.5s`) above `Tier 3`, `Tier 2`, and `Tier 1` (`-1.5s`).

## 360° Quaternion Camera Controls

`CameraController` (`src/scene/cameraContract.ts`) uses unit quaternion composition (`orientationQuat`) for continuous, gimbal-lock-free rotation:

| Action | Mouse / Pointer | Keyboard | Header Control |
| --- | --- | --- | --- |
| **360° Orbit** | Left-drag (`> 4 px`) | `W`, `A`, `S`, `D` or `Shift + Arrows` | — |
| **Zoom** | Mouse wheel / trackpad | `+` (`=`) / `-` (`_`) | `+` / `-` |
| **Pan** | Right-drag, Middle-drag, `Shift + Left-drag` | `ArrowUp` / `Down` / `Left` / `Right` | — |
| **Horizon Tilt (Roll)** | `Alt + Left-drag` | `Q` / `E` | `Horizon tilt` slider (`-180°..+180°`) |
| **Reset Tilt** | — | `0` | `Reset Tilt` |
| **Camera Presets** | Double-click empty space (`Iso`) | `1` (`Iso`), `2` (`Top`), `3` (`Side`), `4` (`Roots-Up`), `5` (`Crown-Up`), `R` (`Iso`) | Preset buttons |
| **Select / Focus Node** | Left-click (`<= 4 px`) / Double-click node | `Escape` clears selection | Neighbor links in `Node Inspector` |

## Search and Filter Bar

The bar above the 3D viewport searches the loaded stack. Matching is a literal, case-insensitive substring test (no regular expressions).

- **Query:** matches node labels, IDs, URIs, graph IDs and kinds, and edge labels, predicates, IDs and endpoint IDs.
- **Tier filter (`All Tiers`):** keeps nodes of one tier. An edge matches when either endpoint is in that tier.
- **Predicate filter (`All Predicates`):** lists only edges with that predicate and lights their endpoints. If the selected predicate no longer exists in the stack (for example after Undo or deleting the last such edge), the filter returns to `All Predicates` and stays there; the query and tier filter are kept.
- **Dimming:** non-matching nodes and edges are dimmed, never removed. The **`×`** button clears the query and both filters and restores the scene.
- **Results:** at most 50 rows are listed at a time; the counter shows the true total (`Showing 50 of N matches`). The list sits on the right side of the bar, so the node you jumped to stays visible in the middle of the viewport. The highlighted result follows its node or edge when modules are reordered or edited, instead of staying at the same row position.
- **Cycling:** **`Enter`**, **`Jump to Match`** or **`↓`** go to the next match and **`↑`** to the previous one, wrapping at both ends. Each jump selects the node, opens it in the `Node Inspector`, moves the camera to it and re-shows its tier if that tier was hidden. An edge result jumps to its source node.
- **Keyboard:** **`/`** or **`Ctrl+K`** (**`Cmd+K`** on macOS) focuses the search box. On layouts where `/` needs `Shift`, use `Ctrl+K`. The first **`Escape`** closes the result list; the next one leaves the search box.

Search settings are not saved and are not part of Undo history. Loading a document or stack resets them.

## Themes, Backdrops, Cloud Shapes & Soft-Cloud Shaders

- **Themes (`dark` / `light` / `neon`):** Drives `lumagrid` `ThemeProvider` (`darkTheme`, `lightTheme`, `NEON_THEME`) and plate/edge color tokens.
- **Backdrop Modes (`Solid` / `Outer Space` / `Blue Sky`):**
  - `Outer Space` renders a procedural nebula dome and 420 seeded stars.
  - `Blue Sky` renders an atmospheric sky dome with diffuse clouds.
- **Plate Shapes & Soft-Cloud GLSL Shaders:** Switch between **`Rectangular`** plates and **`Lenticular`** cloud plates (`SOFT_CLOUD_FRAGMENT_SHADER` + `plateHalo`), with **`Grid`**, **`Force`**, or **`Gravity`** subgraph packing, **`Thickness`** vertical jitter, toggleable **`Node Labels`**, **`Edge Labels`**, **`Planes`**, **`Groupings`**, and **`Neon Glow`**. Blending switches automatically between `NormalBlending` (light/`Blue Sky`) and `AdditiveBlending` (dark/`Outer Space`).
