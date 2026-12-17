# Chapter 6: Security Bounds, WebGL Safety & Verification Gates

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Ingest & Model Bounds](#ingest--model-bounds)
- [XSS & URI Sanitization](#xss--uri-sanitization)
- [WebGL Context Loss & GPU Disposal](#webgl-context-loss--gpu-disposal)
- [8-Tier Verification Runner (`scripts/verify.sh`)](#8-tier-verification-runner-scriptsverifysh)
- [Browser Smoke Test](#browser-smoke-test)

## Ingest & Model Bounds

Untrusted `.json`, `.stack.json`, and `.ttl` payloads are bounded by `DEFAULT_INGEST_LIMITS` (`10 MiB` UTF-8 payload, `10,000` nodes, `40,000` edges) and `DEFAULT_MODEL_LIMITS` (`10,000` nodes, `40,000` edges) before full graph allocation. Prototype-pollution keys (`__proto__`, `constructor`) are isolated using null-prototype maps (`Object.create(null)`).

## XSS & URI Sanitization

- `sanitizeExternalUri()` rejects non-`http:`/`https:` schemes (`javascript:`, `data:`, `file:`) and ASCII control characters; unsafe URIs render as inert `<span>` text (`data-testid="unsafe-uri-text"`).
- All labels, descriptions, properties, and constraints render strictly as escaped React text nodes (`0` `dangerouslySetInnerHTML`).
- In the GitHub Pages documentation viewer (`site-src/md-viewer.ts`), every rendered Markdown HTML fragment passes through `DOMPurify.sanitize()` before DOM insertion and runs Mermaid strictly (`securityLevel: "strict"`).

## WebGL Context Loss & GPU Disposal

`OntologySceneRenderer` tracks every allocated `BufferGeometry`, `Material`, and `Texture` in explicit sets (`trackedGeometries`, `trackedMaterials`, `trackedTextures`, plus backdrop sets) and disposes them deterministically on reload and `dispose()`. Canvas `webglcontextlost` pauses rendering while preserving all React store state and Undo/Redo history.

## 8-Tier Verification Runner (`scripts/verify.sh`)

```bash
bash scripts/verify.sh --quick   # lint (tsc + eslint) + smoke + unit
bash scripts/verify.sh           # lint plus every test file across 8 test tiers
bash scripts/verify.sh --list    # list <stage>\t<tier> inventory
bash scripts/verify.sh --failed  # rerun only failed targets
bash scripts/verify.sh --browser # build, then the headless browser smoke
```

## Browser Smoke Test

The default and `--quick` runs are Node-only. The browser smoke drives headless Chromium with software WebGL (SwiftShader) against the built app and the Pages docs:

```bash
bash scripts/verify.sh --browser          # pnpm run build, then the smoke
pnpm run build && pnpm run smoke:webgl    # the same two steps by hand
```

`pnpm run smoke:webgl` alone tests whatever is already in `dist/`. It prints one `ok - ...` line per check and ends with `SMOKE PASS <n> checks`, or `SMOKE FAIL: <reason>` with exit code 1. A console error, page error, failed or 4xx request, or non-loopback request fails the run. It serves files on an ephemeral `127.0.0.1` port. Besides rendering and docs checks, the journey proves that a search jump moves the camera (including a re-jump from a fixed camera preset), that next and previous follow the Node Inspector, that the highlighted result keeps its entity across a module reorder and Undo, and that the result list leaves the canvas centre uncovered at 1280x720.

It needs an existing Playwright (`playwright-core` or `playwright`, project or system-wide) and Chromium. **It never downloads a browser or installs packages**, and fails if either is missing. Two environment variables override discovery:

| Variable | Value |
| --- | --- |
| `PLAYWRIGHT_MODULE_PATH` | Path to the Playwright `index.mjs`. When set, it must load and export `chromium`; otherwise the run fails with `SMOKE FAIL` naming the variable. There is no fallback to another Playwright |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Path to a Chromium or headless-shell binary |

Without the second variable, the Playwright cache (`PLAYWRIGHT_BROWSERS_PATH`, default `~/.cache/ms-playwright`) is searched using the Linux layout; on other platforms set the executable path. The smoke does not check real GPU drivers or judge colors.
