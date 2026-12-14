# Chapter 1: Getting Started & First Run

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Prerequisites](#prerequisites)
- [Install, Verify & First Run](#install-verify--first-run)
- [Local Network (LAN) Access](#local-network-lan-access)

## Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `12.21.0` (recommended)
- Modern WebGL-capable browser (Chrome, Firefox, Edge, Safari). If WebGL is unavailable, the React + `lumagrid` inspector and analytics panels still operate in structural fallback mode.

## Install, Verify & First Run

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Run the fast baseline verification gate (`lint` + `smoke` + `unit`):
   ```bash
   bash scripts/verify.sh --quick
   ```
   Expected output: `PASS <N>/<N> <secs>s` (exit `0`).
3. Launch the interactive 3D visualizer:
   ```bash
   pnpm run dev
   ```
   Open `http://localhost:5173/` in your browser. You will see the default **Hospitality, IT & Security** 4-tier ontology rendered in `Tier 4: Roots` mode with `Analytics` on the left and `Node Inspector` on the right.

## Local Network (LAN) Access

To share your local dev or preview server with another device on `192.168.1.x`:

```bash
pnpm exec vite --host 0.0.0.0 --port 5173
```

Vite prints all active network interfaces (e.g., `http://192.168.1.245:5173/`). Ensure port `5173` is allowed through any host firewall.
