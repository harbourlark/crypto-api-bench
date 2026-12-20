#!/usr/bin/env node
import { benchmarkExchanges } from './bench.js';
import { formatCsv, formatMarkdown, formatTable } from './format.js';
import { ALL_EXCHANGES, type ExchangeId } from './types.js';

type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

function printHelp(): void {
  console.log(`crypto-api-bench - Benchmark public REST API latency across 10 crypto exchanges

Usage:
  crypto-api-bench [options]

Options:
  --symbol <base>        Base asset symbol (default: BTC)
  --quote <quote>        Quote asset symbol (default: USDT; USD on Coinbase/Kraken)
  --exchanges <list>     Comma-separated list (default: all 10)
                         Choices: ${ALL_EXCHANGES.join(', ')}
  --rounds <n>           Measured rounds per exchange (default: 3)
  --warmup               Run one unmeasured warmup request per exchange first
  --delay-ms <ms>        Delay between rounds per exchange (default: 200)
  --timeout-ms <ms>      Per-request timeout in ms (default: 8000)
  --format <fmt>         Output format: table | json | csv | markdown (default: table)
  -h, --help             Show this help message
`);
}

function parseExchanges(raw: string): ExchangeId[] {
  const valid = new Set<string>(ALL_EXCHANGES);
  const parts = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const unknown = parts.filter((p) => !valid.has(p));
  if (unknown.length > 0) {
    throw new Error(`Unknown exchange(s): ${unknown.join(', ')}. Valid: ${ALL_EXCHANGES.join(', ')}`);
  }
  return parts as ExchangeId[];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let base = 'BTC';
  let quote = 'USDT';
  let exchanges: ExchangeId[] | undefined;
  let rounds = 3;
  let warmup = false;
  let delayMs = 200;
  let timeoutMs = 8000;
  let format: OutputFormat = 'table';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      return;
    } else if (arg === '--symbol' && args[i + 1]) {
      base = args[++i];
    } else if (arg === '--quote' && args[i + 1]) {
      quote = args[++i];
    } else if (arg === '--exchanges' && args[i + 1]) {
      exchanges = parseExchanges(args[++i]);
    } else if (arg === '--rounds' && args[i + 1]) {
      rounds = Number(args[++i]);
    } else if (arg === '--warmup') {
      warmup = true;
    } else if (arg === '--delay-ms' && args[i + 1]) {
      delayMs = Number(args[++i]);
    } else if (arg === '--timeout-ms' && args[i + 1]) {
      timeoutMs = Number(args[++i]);
    } else if (arg === '--format' && args[i + 1]) {
      const f = args[++i].toLowerCase();
      if (f !== 'table' && f !== 'json' && f !== 'csv' && f !== 'markdown') {
        throw new Error(`Unsupported format: ${f}`);
      }
      format = f;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  const report = await benchmarkExchanges({
    base,
    quote,
    exchanges,
    rounds,
    warmup,
    delayMs,
    timeoutMs,
  });

  if (format === 'json') {
    console.log(JSON.stringify(report, null, 2));
  } else if (format === 'csv') {
    console.log(formatCsv(report));
  } else if (format === 'markdown') {
    console.log(formatMarkdown(report));
  } else {
    console.log(formatTable(report));
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
