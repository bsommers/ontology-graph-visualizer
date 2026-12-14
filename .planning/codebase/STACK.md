# Technology Stack

**Analysis Date:** 2026-12-13

## Languages

**Primary:**
- TypeScript `5.9.3` (pinned in `package.json` for `typescript-eslint@8.74.0` compatibility) - All application code (`src/`), GitHub Pages viewer (`site-src/md-viewer.ts`), CLI export (`scripts/export-ir.ts`), and tests (`tests/`)

**Secondary:**
- JavaScript (ESM) - Build/lint configs (`eslint.config.js`), Vite SSR CLI wrapper (`scripts/run-export-ir.mjs`)
- Bash - Verification runner (`scripts/verify.sh`)
- Python `3.14.4` (stdlib only) - Brand asset SVG/PNG generator (`scripts/render-brand-kit.py`)
- GLSL - Custom soft-cloud shader materials embedded in `src/scene/OntologySceneRenderer.ts`

## Runtime

**Environment:**
- Browser (WebGL + ES2022 DOM) - Interactive 3D visualizer (`index.html`, `src/main.tsx`) and static docs hub (`docs/index.html`)
- Node.js `>=22.0.0` (verified `v26.8.1` locally) - Headless Vitest test runner, Vite build/dev server, and `scripts/run-export-ir.mjs`

**Package Manager:**
- pnpm `12.21.0`
- Lockfile: `pnpm-lock.yaml` present (`pnpm-workspace.yaml` configures `allowBuilds: { esbuild: true }` and `minimumReleaseAgeExclude`)

## Frameworks

**Core:**
- React `19.3.1` + ReactDOM `19.3.1` - UI shell, inspector, stack manager, and editor panels (`src/App.tsx`, `src/ui/`)
- `lumagrid` `0.1.1` - Theme provider (`ThemeProvider`, `darkTheme`, `lightTheme`), `WidgetContainer`, and headless `lumagrid/transforms` (`aggregate`, `groupBy`) in `src/ui/VisualizerShell.tsx` and `src/ui/TierAnalyticsPanel.tsx`
- Three.js (`three` `0.187.0`) - WebGL 3D scene rendering, plate geometry, custom GLSL shaders, and raycasting (`src/scene/OntologySceneRenderer.ts`)

**Testing:**
- Vitest `5.1.1` (`@vitest/coverage-v8` `5.1.1`) - Node-environment test runner (`vitest.config.ts`) orchestrated across `smoke`, `unit`, `integration`, `system`, `perf`, `stress`, `torture`, and `security` tiers by `scripts/verify.sh`

**Build/Dev:**
- Vite `8.3.8` (`@vitejs/plugin-react` `6.3.0`) - App dev server, SSR module loader (`scripts/run-export-ir.mjs`), and production bundler with Rolldown manual chunk splitting (`three-core`, `three-engine`, `vendor-react`) in `vite.config.ts`
- esbuild `0.28.2` - Bundles `site-src/md-viewer.ts` into `docs/assets/js/md-viewer.js` via `pnpm run build:pages`
- TypeScript `5.9.3` (`tsc --noEmit`) - Strict type checking (`tsconfig.json`)
- ESLint `10.15.0` (`@eslint/js` `10.0.1`, `typescript-eslint` `8.74.0`, `eslint-plugin-react-hooks` `7.1.1`, `globals` `17.14.0`) - Zero-warning lint gate (`eslint.config.js`)

## Key Dependencies

**Critical:**
- `three` `0.187.0` (`@types/three` `0.187.0`) - 3D WebGL scene graph, custom geometries, and camera projection
- `react` / `react-dom` `19.3.1` (`@types/react` `19.3.1`, `@types/react-dom` `19.3.0`) - Reactive UI controls and 2D/3D viewport coordination
- `lumagrid` `0.1.1` - Dashboard theming and tier/subgraph aggregation transforms (`lumagrid/transforms` kept Node-safe)

**Docs Hub (`site-src/md-viewer.ts` devDependencies bundled to `docs/assets/js/`):**
- `marked` `^15.0.12` + `marked-gfm-heading-id` `^4.1.5` + `marked-alert` `^2.1.2` + `marked-footnote` `^1.4.0` + `marked-highlight` `^2.2.4` + `marked-katex-extension` `^5.1.13` - GFM Markdown parsing
- `dompurify` `^3.5.1` - Client-side HTML sanitization (HTML, SVG, MathML profiles)
- `highlight.js` `^11.12.0` - Code block syntax highlighting
- `katex` `~0.16.47` - Math typesetting
- `mermaid` `^11.17.2` - Lazy-loaded diagram rendering
- `github-markdown-css` `^5.9.0` - Docs styling (`docs/assets/css/github-markdown-dark.css`)

## Configuration

**Environment:**
- No `.env` files or runtime environment variables are read by `src/`, `site-src/`, or `scripts/`
- `.gitignore` excludes `.env` and `.env.*` (except `!.env.example`)
- Docs hub viewer settings are configured via HTML `data-*` attributes on `#md-viewer` in `docs/index.html`

**Build:**
- `tsconfig.json` - ES2022 target, `ESNext` modules, `bundler` resolution, `strict: true`, `noEmit: true`
- `vite.config.ts` - React plugin and Rolldown `codeSplitting` groups
- `vitest.config.ts` - `environment: "node"`, includes `tests/**/*.test.{ts,tsx}`
- `eslint.config.js` - Flat config separating browser globals (`src/`, `site-src/`) and Node globals (`tests/`, `*.config.{ts,js}`)

## Platform Requirements

**Development:**
- Any OS with Node.js `>=22.0.0` and `pnpm` (`12.21.0`); `bash` for `scripts/verify.sh`
- Optional: Python 3 + `inkscape` or `magick` (ImageMagick) only when regenerating PNG brand assets via `scripts/render-brand-kit.py`

**Production:**
- Static browser bundle (`dist/` built by `pnpm run build`) requiring WebGL support
- Static GitHub Pages docs site (`docs/` with pre-bundled `docs/assets/js/md-viewer.js`)

---

*Stack analysis: 2026-12-13*
*Update after major dependency changes*
