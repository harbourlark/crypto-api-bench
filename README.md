# crypto-api-bench

Zero-config TypeScript CLI and library to measure public REST API latency (p50, p95, min, max, avg) and regional reachability across Hyperliquid and 9 major crypto exchanges from your machine or VPS.

Useful when comparing cloud regions (AWS, GCP, Hetzner, Vultr), checking geo-restrictions before deploying a service, or spotting degraded exchange endpoints. No API keys are needed because every probe calls a public order book endpoint through the typed [Siebly](https://siebly.io) TypeScript SDKs.

## Install from npm

Run it straight away with `npx`:

```bash
npx crypto-api-bench --rounds 3 --warmup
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
node dist/cli.js --rounds 5 --warmup
```

Or run directly with `tsx`:

```bash
npm start -- --symbol ETH --rounds 3 --exchanges hyperliquid,binance,okx,coinbase,kraken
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
| `-v`, `--version` | - | Print package version and exit |
| `-h`, `--help` | - | Show usage help |

Invalid CLI arguments exit with code `2`. Both `--flag value` and `--flag=value` forms are supported.

## Library usage

```ts
import { benchmarkExchanges, formatMarkdown } from 'crypto-api-bench';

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
```

Clients are lazily instantiated and cached per exchange (`getExchangeClient`, `clearClientCache`) so keep-alive connections are reused cleanly across rounds.

## Supported exchanges and SDKs

All 10 active Siebly exchange SDKs are supported with zero hardcoded API URLs:

| Exchange | Package | Repository | Docs |
| --- | --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | https://github.com/sieblyio/hyperliquid-api | https://docs.siebly.com/hyperliquid/ |
| Binance | `binance` | https://github.com/tiagosiebler/binance | https://docs.siebly.com/ |
| Bybit | `bybit-api` | https://github.com/tiagosiebler/bybit-api | https://docs.siebly.com/ |
| OKX | `okx-api` | https://github.com/tiagosiebler/okx-api | https://docs.siebly.com/ |
| Bitget | `bitget-api` | https://github.com/tiagosiebler/bitget-api | https://docs.siebly.com/ |
| KuCoin | `kucoin-api` | https://github.com/tiagosiebler/kucoin-api | https://docs.siebly.com/ |
| Gate.io | `gateio-api` | https://github.com/tiagosiebler/gateio-api | https://docs.siebly.com/ |
| Coinbase | `coinbase-api` | https://github.com/tiagosiebler/coinbase-api | https://docs.siebly.com/ |
| Kraken | `@siebly/kraken-api` | https://github.com/sieblyio/kraken-api | https://docs.siebly.com/ |
| HTX | `@siebly/htx-api` | https://github.com/sieblyio/htx-api | https://docs.siebly.com/ |

## Verification

Run the zero-key live mainnet smoke test:

```bash
npm run typecheck
npm run build
npm run smoke
```

## Security note

This tool only reads public market data and does not require API keys. If you extend it to benchmark authenticated endpoints, always configure strict IP whitelists on your exchange API keys and grant only the minimum permissions needed for the endpoints you call. See [SECURITY.md](./SECURITY.md).

## Docs

Full SDK documentation and guides are available at [docs.siebly.com](https://docs.siebly.com/), [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/), [siebly.io](https://siebly.io), and [siebly.com](https://siebly.com).

## Licence

MIT
