# Chapter 6: Security Bounds, WebGL Safety & Verification Gates

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Ingest & Model Bounds](#ingest--model-bounds)
- [XSS & URI Sanitization](#xss--uri-sanitization)
- [WebGL Context Loss & GPU Disposal](#webgl-context-loss--gpu-disposal)
- [8-Tier Verification Runner (`scripts/verify.sh`)](#8-tier-verification-runner-scriptsverifysh)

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
bash scripts/verify.sh           # all 22 targets across 8 test tiers
bash scripts/verify.sh --list    # list <stage>\t<tier> inventory
bash scripts/verify.sh --failed  # rerun only failed targets
```
