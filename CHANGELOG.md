# Changelog

## 0.2.0 - 2026-12-22

- Added pure zero-network `crypto-api-bench/analytics` subpath (also re-exported from root) with `computeLatencyDistribution` (p50, p95, p99, stdDev, jitter, tailRatio), `classifyReachability` (`healthy`, `degraded`, `geo-blocked`, `timeout`, `unreachable`), `summariseBenchmarkReport`, `compareBenchmarkReports`, and `evaluateLatencySlo`.
- Added `formatSummary` and `formatComparison` report formatters.
- Added `--summary`, `--max-p95-ms`, and `--min-success-pct` CLI flags (exits with code `3` on SLO budget violation for CI and VPS preflight checks).
- Added deterministic zero-network `node:test` unit suite (`npm test`), wired into `prepublishOnly` and Node 20/22 CI.
- Extended `src/smoke.ts` with live analytics summary, comparison, and SLO checks.

## 0.1.1 - 2026-12-21

- Added lazy per-exchange public Siebly SDK client caching (`getExchangeClient`, `clearClientCache`) to reuse connections across benchmark rounds.
- Added strict input validation (`ValidationError`, `validateAsset`, `validateExchange`, `validateExchanges`, `validateIntRange`) with order-preserving exchange deduplication.
- Added `AbortSignal` support to `benchmarkExchange` and `benchmarkExchanges` for clean cancellation on `SIGINT`/`SIGTERM` or custom controllers.
- Hardened the CLI with `--flag=value` parsing, `--base` alias, `-v`/`--version`, `realpathSync` entry guard, and exit code `2` on invalid arguments.
- Added zero-key live mainnet smoke suite (`npm run smoke`), `SECURITY.md`, `CONTRIBUTING.md`, and expanded documentation covering all 10 active Siebly SDKs.

## 0.1.0 - 2026-12-20

- Initial release with CLI and TypeScript library benchmarking REST latency (p50, p95, min, max, avg) across Hyperliquid and 9 major crypto exchanges.
