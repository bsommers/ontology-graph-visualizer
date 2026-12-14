# External Integrations

**Analysis Date:** 2026-12-13

## APIs & External Services

**Backend / SPARQL / Triple Store:**
- None (client-side only) - Per `AGENTS.md`, building the FastAPI/Fuseki backend described in `spec/hospitality-ontology-spec.md` is explicitly out of scope; `src/` makes zero network requests (`fetch`, `XMLHttpRequest`, or `WebSocket`)

**GitHub & GitHub Pages (Docs Hub Only):**
- GitHub Raw / Blob Links (`site-src/md-viewer.ts`, `docs/index.html`) - The static documentation viewer fetches relative `.md` files over HTTP (`fetch(doc, { cache: "no-cache" })` in `site-src/md-viewer.ts`) and constructs outbound links to `https://github.com/bsommers/ontology-graph-visualizer/blob/main/...` and `https://raw.githubusercontent.com/bsommers/ontology-graph-visualizer/main/...` using `data-repo="bsommers/ontology-graph-visualizer"`, `data-branch="main"`, and `data-docs-root="docs/"` on `#md-viewer` in `docs/index.html`
  - Auth: None (public repository links only)

**Semantic Web Namespace IRIs (Data Model Only):**
- `src/ingest/stackIo.ts` and `src/ingest/turtleLoader.ts` map standard Turtle `@prefix` IRIs (`rdf`, `rdfs`, `owl`, `xsd`, `sh`, `dcterms`, `bfo`, `iao`, `cco`, `swo`, `prov`, `uco`, `d3f`, `ogv`) as string identifiers during local parsing/serialization; no remote vocabulary dereferencing occurs

## Data Storage

**Databases:**
- None - All ontology graphs, stacks, and presets live in memory (`src/ui/useVisualizerStore.ts`, `src/model/stackComposer.ts`)

**Local File I/O & Browser Storage:**
- Browser File Upload / Download (`src/ui/`) - Users import `.json` / `.ttl` files from local disk via `<input type="file">` and export serialized `scene-ir`, `stack-json`, `turtle`, or `summary` bundles as client-side downloads; no `localStorage` or `sessionStorage` is used
- Local Filesystem (`scripts/export-ir.ts`) - CLI tool reads `.ttl`/`.json` inputs and writes serialized exports to `output/` (default paths under `output/`, gitignored except `output/README.md`)
- Read-Only Source Fixtures (`raw_inputs/`) - Local `.ttl` and `.stack.json` ontology datasets (gitignored except `raw_inputs/README.md`)

**Caching:**
- None

## Authentication & Identity

**Auth Provider:**
- None - No authentication, user accounts, or session tokens

## Monitoring & Observability

**Error Tracking:**
- None

**Analytics:**
- None

**Logs:**
- Browser `console.warn` on Mermaid diagram parse errors in `site-src/md-viewer.ts`
- Verification logs and JUnit XML reports written locally to `target/verify/` (`target/verify/STATUS`, `target/verify/summary.tsv`, `target/verify/report.md`, `target/verify/junit.xml`) by `scripts/verify.sh`

## CI/CD & Deployment

**Hosting:**
- GitHub Pages - Static documentation showcase served from `docs/` (`https://bsommers.github.io/ontology-graph-visualizer/` referenced in `docs/index.html`)

**CI Pipeline:**
- None configured in-repo (`.github/workflows/` is not present)
- Local verification gate via `scripts/verify.sh` (`--quick` for `lint` + `smoke` + `unit`; full mode adds `integration`, `system`, `perf`, `stress`, `torture`, `security`)

## Environment Configuration

**Development:**
- Required env vars: None
- Secrets location: None needed (`.env` and `.env.*` are gitignored in `.gitignore`)
- Mock/stub services: Built-in in-memory ontology presets (`Hospitality, IoT & Security` and `SaaS Cloud, DevSecOps & AI (BFO 2020)` in `src/ingest/ontologyCatalog.ts`)

**Production:**
- Static client-side build (`dist/`) and static docs hub (`docs/`) require no backend services or secrets

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None

---

*Integration audit: 2026-12-13*
*Update when adding/removing external services*
