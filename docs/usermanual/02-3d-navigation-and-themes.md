# Chapter 2: 3D Navigation, Crown/Roots Flip & Themes

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Crown vs. Roots Axis Inversion](#crown-vs-roots-axis-inversion)
- [360° Quaternion Camera Controls](#360-quaternion-camera-controls)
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

## Themes, Backdrops, Cloud Shapes & Soft-Cloud Shaders

- **Themes (`dark` / `light` / `neon`):** Drives `lumagrid` `ThemeProvider` (`darkTheme`, `lightTheme`, `NEON_THEME`) and plate/edge color tokens.
- **Backdrop Modes (`Solid` / `Outer Space` / `Blue Sky`):**
  - `Outer Space` renders a procedural nebula dome and 420 seeded stars.
  - `Blue Sky` renders an atmospheric sky dome with diffuse clouds.
- **Plate Shapes & Soft-Cloud GLSL Shaders:** Switch between **`Rectangular`** plates and **`Lenticular`** cloud plates (`SOFT_CLOUD_FRAGMENT_SHADER` + `plateHalo`), with **`Grid`**, **`Force`**, or **`Gravity`** subgraph packing, **`Thickness`** vertical jitter, toggleable **`Node Labels`**, **`Edge Labels`**, **`Planes`**, **`Groupings`**, and **`Neon Glow`**. Blending switches automatically between `NormalBlending` (light/`Blue Sky`) and `AdditiveBlending` (dark/`Outer Space`).
