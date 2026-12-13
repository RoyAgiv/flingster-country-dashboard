# Performance measurement (issue #7, 2026-12-13)

Measured locally on hyde-m6-2 with headless Chromium (Playwright), mobile
viewport 390x844, serving this repository over loopback with gzip (as GitHub
Pages does). "Ready" = worldwide coverage rendered (`#World_Coverage` shows a
percentage) and country table rows present. Live provider API calls were
blocked in the harness; data files are the repository's real `data/*.json`.

| Scenario | Ready time | Total transfer (gzip) | `data/history.json` transfer / decoded | DOMContentLoaded | Long tasks (max) | JS heap |
| --- | ---: | ---: | --- | ---: | --- | ---: |
| Cold, local loopback | 784 ms | 1,845,271 B | 1,733,830 B / 6,962,852 B | 307 ms | 133 ms | 24.8 MB |
| Warm reload, same context | 466 ms | 1,845,271 B | 1,733,830 B / 6,962,852 B | — | — | — |
| Throttled 1.6 Mbps down / 150 ms latency (CDP) | 10,145 ms | 1,845,271 B | 1,733,830 B / 6,962,852 B (8,478 ms fetch) | 1,410 ms | 148 ms | 35.6 MB |

Notes:

- Raw data sizes at measurement: `data/history.json` 6,962,723 B raw /
  ~1.80 MB gzip; `data/network.json` 3,007,094 B raw / 591,333 B gzip.
  The network file is **not** fetched on landing (fetch-on-open only,
  asserted by `scripts/browser-smoke.mjs`); a landing visitor who never
  opens Network Explorer never pays for it.
- History is still fetched eagerly because the worldwide trend and country
  deltas need same-pool baselines on first paint; splitting/aggregating the
  series would change the collector's canonical data and risk losing raw
  export provenance, so it was deliberately not done. The loader is
  time-boxed (15 s timeout/abort), keeps prior data on failure, and treats
  corrupt JSON / offline / 304 (ETag revalidation) without blanking the
  overview — covered by unit tests in
  `tests/coverage-loading-hierarchy.test.mjs` and the browser smoke test's
  unavailable-network fixture.
- Main-thread cost is modest: no long task over ~250 ms in any measured run;
  JS heap 25–36 MB at 390px. Cold-vs-throttled ready time is dominated by
  the one `history.json` transfer, not by parsing/rendering.

Reproduce: `npm install --no-save playwright@1.57.0`, serve the repo root
with gzip, load at 390px with the live API blocked, and time until
`#World_Coverage` shows a percentage and `#Country_Table` has rows
(the harness used for the numbers above was throwaway; the in-repo
`scripts/browser-smoke.mjs` is the permanent regression check).
