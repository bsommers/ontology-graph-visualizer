# Test Suites

Tests are organized by verification tier and auto-discovered by `scripts/verify.sh`.

| Directory | Purpose |
|---|---|
| `smoke/` | Fast boot, dependency resolution, and config sanity (`< 2 s`) |
| `unit/` | Pure logic in isolation: model invariants, layout math, camera bounds |
| `integration/` | Component/adapter contracts, ingestion round-trips, UI widget seams |
| `system/` | End-to-end user journeys |
| `perf/` | Latency and memory budget ratchets |
| `stress/` | Rapid interactions and high-volume state transitions |
| `torture/` | Fault injection, WebGL context loss, resource disposal checks |
| `security/` | Input bounds, untrusted payload rejection, XSS/URI guards |
| `fixtures/` | Shared deterministic test fixtures |

## Running

```bash
scripts/verify.sh --quick
scripts/verify.sh --tier smoke,unit
scripts/verify.sh --only unit:graph-model --match "cross-tier"
scripts/verify.sh
```
