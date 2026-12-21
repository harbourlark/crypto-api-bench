# Changelog

## 0.1.1 - 2026-12-21

- Added lazy per-exchange public Siebly SDK client caching (`getExchangeClient`, `clearClientCache`) to reuse connections across benchmark rounds.
- Added strict input validation (`ValidationError`, `validateAsset`, `validateExchange`, `validateExchanges`, `validateIntRange`) with order-preserving exchange deduplication.
- Added `AbortSignal` support to `benchmarkExchange` and `benchmarkExchanges` for clean cancellation on `SIGINT`/`SIGTERM` or custom controllers.
- Hardened the CLI with `--flag=value` parsing, `--base` alias, `-v`/`--version`, `realpathSync` entry guard, and exit code `2` on invalid arguments.
- Added zero-key live mainnet smoke suite (`npm run smoke`), `SECURITY.md`, `CONTRIBUTING.md`, and expanded documentation covering all 10 active Siebly SDKs.

## 0.1.0 - 2026-12-20

- Initial release with CLI and TypeScript library benchmarking REST latency (p50, p95, min, max, avg) across Hyperliquid and 9 major crypto exchanges.
