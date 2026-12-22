# crypto-api-bench

[![npm version](https://img.shields.io/npm/v/crypto-api-bench.svg)](https://www.npmjs.com/package/crypto-api-bench)

Zero-config TypeScript CLI and library to measure public REST API latency (p50, p95, p99, jitter, tail ratio), regional reachability, and latency SLO compliance across Hyperliquid and 9 major crypto exchanges from your machine or VPS.

Useful when comparing cloud regions (AWS, GCP, Hetzner, Vultr), detecting geo-blocks before deploying a service, checking cross-exchange mid-price spread, or running latency budget checks in CI. No API keys are needed because every probe calls a public order book endpoint through the typed [Siebly](https://siebly.io) ([siebly.com](https://siebly.com)) TypeScript SDKs.

## Install from npm

Run it straight away with `npx`:

```bash
npx crypto-api-bench --rounds 3 --warmup --summary
```

Or install it globally to get the `crypto-api-bench` command:

```bash
npm install -g crypto-api-bench
crypto-api-bench --help
```

Use it as a library in your own TypeScript or Node.js project:

```bash
npm install crypto-api-bench
```

## Quick start (from source)

```bash
npm install
npm run build
node dist/cli.js --rounds 5 --warmup --summary
```

Or run directly with `tsx`:

```bash
npm start -- --symbol ETH --rounds 3 --exchanges hyperliquid,binance,okx,coinbase,kraken --summary
```

## CLI options

| Option | Default | Description |
| --- | --- | --- |
| `--symbol`, `--base <asset>` | `BTC` | Base asset symbol (e.g. `BTC`, `ETH`, `SOL`) |
| `--quote <asset>` | `USDT` | Quote asset (`USD` is used automatically on Coinbase and Kraken when `USDT` is passed) |
| `--exchanges <list>` | all 10 | Comma-separated subset of exchanges (deduplicated) |
| `--rounds <n>` | `3` | Number of measured REST calls per exchange (1 to 50) |
| `--warmup` | `false` | Perform one unmeasured call per exchange first to exclude cold TLS handshakes |
| `--delay-ms <ms>` | `200` | Delay between consecutive rounds per exchange (0 to 60000) |
| `--timeout-ms <ms>` | `8000` | Per-request timeout in milliseconds (500 to 60000) |
| `--format <fmt>` | `table` | `table`, `markdown`, `csv`, or `json` |
| `--summary` | `false` | Include regional analytics summary (reachability breakdown, median p50, cross-exchange mid spread) |
| `--max-p95-ms <ms>` | - | Optional SLO budget: exit with code `3` if any probed exchange p95 exceeds `<ms>` |
| `--min-success-pct <pct>` | - | Optional SLO budget: exit with code `3` if success rate drops below `<pct>` (0 to 100) |
| `-v`, `--version` | - | Print package version and exit |
| `-h`, `--help` | - | Show usage help |

Invalid CLI arguments exit with code `2`. SLO violations exit with code `3`. Both `--flag value` and `--flag=value` forms are supported.

## Library usage

```ts
import {
  benchmarkExchanges,
  evaluateLatencySlo,
  formatMarkdown,
  formatSummary,
  summariseBenchmarkReport,
} from 'crypto-api-bench';

const controller = new AbortController();

const report = await benchmarkExchanges({
  base: 'BTC',
  quote: 'USDT',
  rounds: 5,
  warmup: true,
  timeoutMs: 6000,
  exchanges: ['hyperliquid', 'binance', 'okx', 'coinbase', 'kraken'],
  signal: controller.signal,
});

console.log(formatMarkdown(report));
console.log(formatSummary(summariseBenchmarkReport(report)));

const slo = evaluateLatencySlo(report, {
  requiredExchanges: ['hyperliquid', 'okx'],
  maxP95Ms: 500,
  minSuccessRatePct: 100,
});
console.log('SLO passed:', slo.passed);
```

### Pure zero-network analytics subpath

Import `crypto-api-bench/analytics` when analysing saved JSON reports, comparing two cloud regions, or running latency budget checks without instantiating exchange clients:

```ts
import {
  classifyReachability,
  compareBenchmarkReports,
  computeLatencyDistribution,
  evaluateLatencySlo,
  summariseBenchmarkReport,
} from 'crypto-api-bench/analytics';
```

Clients are lazily instantiated and cached per exchange (`getExchangeClient`, `clearClientCache`) so keep-alive connections are reused cleanly across rounds.

## Supported exchanges and SDKs

All 10 active Siebly exchange SDKs are supported with zero hardcoded API URLs:

| Exchange | Package | Repository | Docs |
| --- | --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | https://github.com/sieblyio/hyperliquid-api | https://docs.siebly.com/hyperliquid/ |
| Binance | `binance` | https://github.com/sieblyio/binance | https://docs.siebly.com/binance/ |
| Bybit | `bybit-api` | https://github.com/sieblyio/bybit-api | https://docs.siebly.com/bybit/ |
| OKX | `okx-api` | https://github.com/sieblyio/okx-api | https://docs.siebly.com/okx/ |
| Bitget | `bitget-api` | https://github.com/sieblyio/bitget-api | https://docs.siebly.com/bitget/ |
| KuCoin | `kucoin-api` | https://github.com/sieblyio/kucoin-api | https://docs.siebly.com/kucoin/ |
| Gate.io | `gateio-api` | https://github.com/sieblyio/gateio-api | https://docs.siebly.com/gateio/ |
| Coinbase | `coinbase-api` | https://github.com/sieblyio/coinbase-api | https://docs.siebly.com/coinbase/ |
| Kraken | `@siebly/kraken-api` | https://github.com/sieblyio/kraken-api | https://docs.siebly.com/kraken/ |
| HTX | `@siebly/htx-api` | https://github.com/sieblyio/htx-api | https://docs.siebly.com/htx/ |

## Verification

Run the typecheck, build, deterministic unit tests, and zero-key live mainnet smoke test:

```bash
npm run typecheck
npm run build
npm test
npm run smoke
```

## Security note

This tool only reads public market data and does not require API keys. If you extend it to benchmark authenticated endpoints, always configure strict IP whitelists on your exchange API keys and grant only the minimum permissions needed for the endpoints you call. See [SECURITY.md](./SECURITY.md).

## Docs

Full SDK documentation and guides are available at [docs.siebly.com](https://docs.siebly.com/), [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/), [siebly.io](https://siebly.io), and [siebly.com](https://siebly.com).

## Licence

MIT
