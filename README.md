# crypto-api-bench

Zero-config TypeScript CLI and library to measure public REST API latency (p50, p95, min, max) and regional reachability across Hyperliquid and 9 major crypto exchanges from your machine or VPS.

Useful when comparing cloud regions (AWS, GCP, Hetzner, Vultr), checking geo-restrictions before deploying a service, or spotting degraded exchange endpoints. No API keys are needed because every probe calls a public orderbook endpoint.

## Install from npm

Run it straight away with `npx`:

```bash
npx crypto-api-bench --help
```

Or install it globally to get the `crypto-api-bench` command:

```bash
npm install -g crypto-api-bench
crypto-api-bench --help
```

Use it as a library in your own project:

```bash
npm install crypto-api-bench
```

## Quick start

```bash
npm install
npm run build
node dist/cli.js --rounds 5 --warmup
```

Or run directly with `tsx`:

```bash
npm start -- --symbol ETH --rounds 3 --exchanges hyperliquid,binance,okx,coinbase,kraken
```

## CLI options

| Option | Default | Description |
| --- | --- | --- |
| `--symbol <base>` | `BTC` | Base asset symbol (e.g. `BTC`, `ETH`, `SOL`) |
| `--quote <quote>` | `USDT` | Quote asset (`USD` is used automatically on Coinbase and Kraken when `USDT` is passed) |
| `--exchanges <list>` | all 10 | Comma-separated subset of exchanges |
| `--rounds <n>` | `3` | Number of measured REST calls per exchange |
| `--warmup` | `false` | Perform one unmeasured call per exchange first to exclude cold TLS handshakes |
| `--delay-ms <ms>` | `200` | Delay between consecutive rounds per exchange |
| `--timeout-ms <ms>` | `8000` | Per-request timeout in milliseconds |
| `--format <fmt>` | `table` | `table`, `markdown`, `csv`, or `json` |

## Library usage

```ts
import { benchmarkExchanges, formatMarkdown } from 'crypto-api-bench';

const report = await benchmarkExchanges({
  base: 'BTC',
  quote: 'USDT',
  rounds: 5,
  warmup: true,
  exchanges: ['hyperliquid', 'binance', 'okx', 'coinbase', 'kraken'],
});

console.log(formatMarkdown(report));
```

## Supported exchanges and SDKs

All 10 exchanges are queried through typed TypeScript SDKs with zero hardcoded API URLs:

| Exchange | Package | Repository |
| --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | https://github.com/sieblyio/hyperliquid-api |
| Binance | `binance` | https://github.com/sieblyio/binance |
| Bybit | `bybit-api` | https://github.com/sieblyio/bybit-api |
| OKX | `okx-api` | https://github.com/sieblyio/okx-api |
| Bitget | `bitget-api` | https://github.com/sieblyio/bitget-api |
| KuCoin | `kucoin-api` | https://github.com/sieblyio/kucoin-api |
| Gate.io | `gateio-api` | https://github.com/sieblyio/gateio-api |
| Coinbase | `coinbase-api` | https://github.com/sieblyio/coinbase-api |
| Kraken | `@siebly/kraken-api` | https://github.com/sieblyio/kraken-api |
| HTX | `@siebly/htx-api` | https://github.com/sieblyio/htx-api |

## Security note

This tool only reads public market data and does not require API keys. If you extend it to benchmark authenticated endpoints, always configure strict IP whitelists on your exchange API keys and grant only the minimum read permissions required.

## Docs

SDK documentation is available at [docs.siebly.com](https://docs.siebly.com/) and [siebly.io](https://siebly.io).

## Licence

MIT
