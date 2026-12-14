# How-To Recipes & Troubleshooting

## Recipe 1: Explore the Default Hospitality 4-Tier Stack

1. Start the dev server (`pnpm run dev`) and open the URL printed by Vite (default `http://localhost:5173/`).
2. The viewport boots with the default **Hospitality, IT & Security** stack (`hospitality-it-sec-4tier`) in **`Tier 4: Roots`** orientation:
   - **Top (`Tier 1`):** `bfo-core` (BFO Upper Ontology)
   - **Upper-Middle (`Tier 2`):** `cco-bridge` (CCO Enterprise & Security Bridge)
   - **Lower-Middle (`Tier 3`):** `hosp-domain` & `iot-sec-domain`
   - **Bottom (`Tier 4`):** 3 interconnected Knowledge Graphs (`hotel-ops`, `smart-building-iot`, `security-network`)
3. Press **`F`** (or click **`Tier 4: Roots (F)`** in the header) to smoothly invert the vertical tree axis over `450 ms` into **`Tier 4: Crown`**, elevating the three operational KGs to the canopy above the domain, middle, and BFO trunk layers.
4. Click **`Crown-Up`** (or press **`5`**) to flip to `tier4-crown` and frame the scene from an elevated crown vantage, or click **`Roots-Up`** / press **`4`** to inspect from the roots vantage.
5. Toggle individual tier plates on/off in the **`Analytics`** sidebar chips (`T1`–`T4`) or via **`Shift+1`** .. **`Shift+4`**.

---

## Recipe 2: Free 360° Orbit, Zoom, Pan & Horizon Tilt

The `CameraController` uses unit quaternion composition so you can tumble continuously across polar poles (`0..2π`) and roll the horizon continuously (`-180°..+180°`) without gimbal lock.

| Action | Pointer / Mouse | Keyboard | Toolbar Control |
| --- | --- | --- | --- |
| **360° Orbit / Rotate** | Left-drag | `W` / `A` / `S` / `D` or `Shift + Arrow` keys | — |
| **Zoom In / Out** | Mouse wheel / trackpad scroll | `+` (`=`) / `-` (`_`) | `+` / `-` buttons |
| **Camera-Plane Pan** | Right-drag, Middle-drag, or `Shift + Left-drag` | `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` | — |
| **Horizon Tilt (Roll)** | `Alt + Left-drag` | `Q` (roll left) / `E` (roll right) | `Horizon tilt` slider (`-180` to `180`) |
| **Reset Horizon Tilt** | — | `0` | `Reset Tilt` button |
| **Camera Presets** | Double-click empty background (resets to `Iso`) | `1` (`Iso`), `2` (`Top`), `3` (`Side`), `4` (`Roots-Up`), `5` (`Crown-Up`), `R` (`Iso`) | Preset pill group |
| **Focus Node** | Double-click a node | — | Click node link in `Node Inspector` |
| **Clear Selection** | Left-click empty background | `Escape` | `Close` button in `Node Inspector` |

*(Note: Keyboard shortcuts are ignored while typing inside `<input>`, `<textarea>`, or `<select>` controls.)*

---

## Recipe 3: Switch Themes, Backdrops & Neon Filament Glow

1. **Theme Mode (`dark` / `light` / `neon`):** Click **`dark`**, **`light`**, or **`neon`** in the header toolbar. This updates `lumagrid`'s `ThemeProvider` (`darkTheme`, `lightTheme`, or `NEON_THEME`) as well as tier plate colors, edge colors, and highlight colors.
2. **3D Backdrop Dome (`Solid` / `Outer Space` / `Blue Sky`):**
   - **`Solid`:** Flat theme background color.
   - **`Outer Space`:** Procedural obsidian nebula dome with a 420-star seeded starfield (`#030510` clear color).
   - **`Blue Sky`:** Procedural atmospheric gradient dome with wispy diffuse clouds (`#7ab8ef` clear color).
3. **Neon Filament Glow:** Click **`Neon Glow`** in the header to toggle tubular emissive sheaths around every 3D cubic Bézier edge. The renderer automatically selects additive blending on dark/`Outer Space` scenes and normal blending on `Blue Sky`/`light` scenes for crisp contrast.

---

## Recipe 4: Click-Inspect Nodes, Grouped Edges & Cross-Tier Lineage

1. Left-click any node in the 3D viewport (keeping pointer drag travel `<= 4 px` so it registers as a click rather than an orbit drag). Try **`Room_204`** or **`MobileKey_441`**.
2. The renderer scales up the selected node (`1.4x`), dims unrelated nodes/edges, and illuminates all connected edges and cross-tier ancestors.
3. The right-hand **`Node Inspector`** (`NodeInspectorPanel`) displays:
   - Tier badge (`T1`–`T4`), `NodeKind`, and owning subgraph label.
   - Description, sanitized external URI (`http:`/`https:` rendered as a safe external link; unsafe schemes rendered as plain text), key-value **Properties**, and SHACL/domain **Constraints**.
   - **Incoming Edges** and **Outgoing Edges**, grouped into **`Cross-Tier`**, **`Inter-Graph`**, and **`Intra-Graph`** buckets.
   - **Cross-Tier Lineage** badges ordered by `Tier 1`..`Tier 4`.
4. Click any neighbor button or cross-tier lineage chip inside the inspector to jump selection and focus the camera directly onto that node.

---

## Recipe 5: Load or Swap Tier 1–3 Ontology Modules

1. Select the **`Stack & KGs`** tab in the left sidebar (`StackManagerPanel`).
2. **Tier 2 — Middle-Tier Ontologies:**
   - Toggle **`Mode: append`** vs **`Mode: replace`** depending on whether you want to layer multiple middle ontologies or replace the active middle tier.
   - Click a built-in catalog preset (e.g., **`+ PROV-O`** or **`+ SOSA`**) or upload a custom `.ttl` / `.json` module via **`Load Tier 2 (.ttl / .json)`**.
3. **Tier 3 — Domain Ontologies:**
   - Toggle **`Mode: append`** / **`Mode: replace`**.
   - Click a catalog domain (e.g., **`+ Healthcare`** or **`+ Supply`**) or upload a custom module via **`Load Tier 3 (.ttl / .json)`**.
4. **Tier 1 — Upper Foundation (Advanced):**
   - Expand **`Advanced: Tier 1 Upper Foundation`**.
   - Switch between **`BFO Core Upper Ontology`** and **`DOLCE-Lite Upper Foundation`**, or upload a custom Tier 1 `.ttl` / `.json` via **`Swap Tier 1 Foundation (.ttl / .json)`**.
5. If swapping a module removes nodes referenced by cross-layer edges, `composeStack()` automatically prunes dangling edges and displays the pruned count above the Tier 2 section (`Pruned N dangling cross-layer edge(s) after layer swap`).

---

## Recipe 6: Create Tier 4 KGs, Add Typed Nodes, Link & Save/Dump Stacks

1. Open the **`Stack & KGs`** tab in the left sidebar.
2. **Create a Knowledge Graph:** Under **New Knowledge Graph**, enter a graph name (e.g., `Guest Loyalty KG`) and optional domain tag, then click **`+ Create Knowledge Graph`**. A new subgraph pad appears on the Tier 4 plate.
3. **Add Typed Nodes:** Under **Add Node to KG**, select the target Tier 4 graph, enter a label (e.g., `Sensor_205`), pick a kind (`instance`, `event`, `class`, `property`, `shape`), optionally pick an **`(optional rdf:type)`** Tier 2/3 class node, and click **`+ Add Node`**.
4. **Link Across Graphs or Tiers:** Under **Link Nodes / Graphs**, pick any **Link source node**, enter a predicate (e.g., `rdf:type`, `owl:sameAs`, `hosp:monitors`), pick any **Link target node**, and click **`+ Link Nodes`**.
5. **Load / Save / Dump:**
   - **`Save Stack`:** Downloads `<stack-id>.stack.json` (`schemaVersion: "stack-1.0.0"`).
   - **`Load Stack`:** Imports a `.stack.json` bundle, a Scene IR `.json`, or a `.ttl` file.
   - **`Dump Stack`:** Opens an inline preview supporting **`Stack Bundle (.stack.json)`**, **`Composed Scene IR (.json)`**, **`Turtle (.ttl)`**, and **`Text Summary (.txt)`**, with one-click **Copy** and **Download**.
   - **`Reset Default Stack`:** Restores the default Hospitality, IT & Security 4-tier stack.

---

## Recipe 7: Export JSON-IR / Stack Bundles & Verify Locally

![CLI Export, Vite Chunk Splitting, and Verification Gate](assets/examples/cli-export-and-verify-flow.svg)
*CLI export options, Vite/Rolldown chunk splitting, and 22-stage verification gate.*

1. Export the default sample, a `stack-1.0.0` bundle, or a Turtle file in `raw_inputs/` to `output/`:
   ```bash
   pnpm run export-ir --sample output/hospitality-4tier.json
   pnpm run export-ir --sample-stack output/hospitality-stack.json
   node scripts/run-export-ir.mjs output/hospitality-stack.json --format turtle --include-ogv-metadata
   ```
2. Run the fast verification gate before every commit:
   ```bash
   bash scripts/verify.sh --quick
   ```
3. Run the full verification suite and production build before finishing a milestone:
   ```bash
   bash scripts/verify.sh && pnpm run build
   ```
4. If any stage fails, inspect only the named excerpt file (e.g., `target/verify/unit_graph-model/fail.txt`) and re-run just failed stages with `bash scripts/verify.sh --failed`.

---

## Recipe 8: Interactive Editing, Click-to-Link, Source Tab & `move-xz` 3D Dragging

![Interactive Editor, Click-to-Link & XZ Drag Workflow](assets/examples/editor-and-drag-workflow.svg)
*Pure transactional CRUD, Click-to-Link, Source editor, and horizontal XZ plate-constrained dragging.*

1. Open the **`Editor`** tab (`EditorPanel.tsx`) to create, rename, or update nodes, edges, properties, and SHACL constraints.
2. Upper-tier (**Tier 1–2**) edits are locked by default; toggle **`Unlock Upper Tiers (T1–T2)`** when editing foundational or middle-tier classes.
3. Click **`Pick Source -> Target in 3D`** to wire edges by clicking source and target nodes directly in the 3D scene.
4. Open the inline **`Source`** sub-tab to inspect or edit live `stack-1.0.0` JSON or Turtle (`.ttl`, with optional **`Include OGV tier/graph metadata`**).
5. Click **`Move XZ`** (`"move-xz"` pointer mode) to drag nodes horizontally across their tier plate (`manualOffsets`), preserving `Y` across Crown ↔ Roots flips. Press **`Escape`** to exit or **`Ctrl+Z` / `Ctrl+Shift+Z`** to undo/redo.

---

## Recipe 9: Load the BFO 2020 SaaS, Cloud, DevSecOps & AI Stack

1. Open the **`Stack & KGs`** tab (`StackManagerPanel`).
2. Click **`Load SaaS Cloud, DevSecOps & AI (BFO 2020)`** to switch to the 15-subgraph, 127-node, 218-edge stack (BFO 2020, CCO 2.0, IAO/SWO, PROV-O, UCO/D3FEND, Cloud/CI-CD/SecScan/Ops/SOC-CIRT/SaaS domains, and VPC/EKS/Istio/Envoy/Kong/LiteLLM/MCP/PagerDuty/CIRT KGs).
3. Click **`litellm-ai-gateway`** or **`CIRT-2026-07`** to inspect cross-tier inheritance up to BFO 2020, or use **`Undo`** to return to Hospitality.

---

## Troubleshooting Matrix

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| Alert banner: `WebGL unavailable in this environment — displaying structural panels only.` | Headless browser, disabled hardware acceleration, or missing WebGL context | Enable WebGL in browser settings or inspect structural counts/lineage via the React + `lumagrid` panels |
| Alert banner: `WebGL context lost — rendering paused.` | GPU driver reset or too many active WebGL tabs | Wait for automatic `webglcontextrestored` recovery, or reload the page; React stack state remains intact |
| File upload rejected with `Payload size ... exceeds limit 10485760 bytes.` | Input `.json` or `.ttl` exceeds the `10 MiB` (`DEFAULT_INGEST_LIMITS.maxPayloadBytes`) bound | Trim or split the ontology into modular Tier 2/3/4 files under `10 MiB` (`<= 10,000` nodes, `<= 40,000` edges) |
| Node upload fails with `NODE_LIMIT_EXCEEDED` / `EDGE_LIMIT_EXCEEDED` | Document exceeds `10,000` nodes or `40,000` edges | Filter or shard Tier 4 KGs before ingestion |
| External URI in `Node Inspector` is not clickable | URI uses a non-`http:`/`https:` scheme (e.g., `javascript:`, `file:`, relative path) or contains control characters | Intentionally rendered as inert text by `sanitizeExternalUri()`; use valid `http://` or `https://` IRIs |
| `scripts/verify.sh` exits with code `2` | Invalid flag, unknown stage name, or empty `--match` target | Run `bash scripts/verify.sh --list` to see valid `<stage>` names |
| `scripts/render-brand-kit.py` fails with `Failed to rasterize ...` | Neither `inkscape` nor `magick` is installed on `PATH` | Install Inkscape or ImageMagick (`magick`), then re-run `python3 scripts/render-brand-kit.py` |
| `tsc` / ESLint breaks after upgrading TypeScript | TypeScript upgraded to `>= 6.1.0` / `7.x` against `typescript-eslint@8.74.0` | Keep `typescript` pinned to `5.9.3` (requires `< 6.1.0`) per `AGENTS.md` |
