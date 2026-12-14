# Chapter 7: Troubleshooting & FAQ

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Troubleshooting Matrix](#troubleshooting-matrix)
- [Frequently Asked Questions](#frequently-asked-questions)

## Troubleshooting Matrix

| Symptom | Cause | Remedy |
| --- | --- | --- |
| `WebGL unavailable in this environment` banner | WebGL disabled or headless GPU blocked | Enable WebGL hardware acceleration or inspect panels in structural mode |
| `WebGL context lost — rendering paused.` | GPU reset or context eviction | Wait for automatic `webglcontextrestored`; React stack/editor state stays intact |
| Upload rejected: `Payload size ... exceeds limit 10485760 bytes.` | Input exceeds `10 MiB` cap | Split into modular Tier 2/3/4 `.ttl` files under `10 MiB` |
| External URI in `Node Inspector` isn't clickable | Non-`http(s):` URI or control characters | Expected behavior of `sanitizeExternalUri()`; use `http://` or `https://` |
| Keyboard shortcuts (`F`, `W`, `R`) don't fire | Focus is inside `<input>`, `<textarea>`, `<select>`, or `contentEditable` | Click the 3D viewport canvas or press `Escape` to leave form inputs |
| LAN clients on `192.168.1.x` cannot reach dev server | Vite bound only to `localhost` or blocked by firewall | Run `pnpm exec vite --host 0.0.0.0 --port 5173` and allow TCP `5173` |
| `docs/index.html` fails to fetch `.md` files via `file://` | Browser `fetch()` blocks `file://` origin | Serve `docs/` over HTTP (`pnpm exec vite preview` or `python3 -m http.server`) |

## Frequently Asked Questions

- **How do I switch to the BFO 2020 SaaS / Cloud / DevSecOps stack?** Open **`Stack & KGs`** and click **`Load SaaS Cloud, DevSecOps & AI (BFO 2020)`**, or upload `raw_inputs/saas-cloud-devsecops-4tier.stack.json` via **`Load Stack`**.
- **Does `move-xz` dragging break Crown ↔ Roots flipping?** No. `manualOffsets` only adjusts horizontal `(dx, dz)` coordinates; plate `Y` elevation and vertical thickness remain invariant under `F` flips.
- **Why does standard Turtle export omit `ogv:` metadata by default?** To emit clean standard RDF/OWL/SHACL by default; enable **`Include OGV tier/graph metadata`** (or `--include-ogv-metadata`) for lossless tier/subgraph round-trips.
