#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateLatencySlo, summariseBenchmarkReport } from './analytics.js';
import { benchmarkExchanges } from './bench.js';
import { formatCsv, formatMarkdown, formatSummary, formatTable } from './format.js';
import { ALL_EXCHANGES, type ExchangeId } from './types.js';
import { ValidationError, validateExchanges, validateIntRange } from './validation.js';

type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

function readPackageVersion(): string {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const pkgPath = resolve(dir, '..', 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function printHelp(): void {
  console.log(`crypto-api-bench v${readPackageVersion()} - Benchmark public REST API latency across 10 crypto exchanges

Usage:
  crypto-api-bench [options]

Options:
  --symbol, --base <asset>  Base asset symbol (default: BTC)
  --quote <asset>           Quote asset symbol (default: USDT; USD on Coinbase/Kraken)
  --exchanges <list>        Comma-separated list (default: all 10)
                            Choices: ${ALL_EXCHANGES.join(', ')}
  --rounds <n>              Measured rounds per exchange, 1-50 (default: 3)
  --warmup                  Run one unmeasured warmup request per exchange first
  --delay-ms <ms>           Delay between rounds per exchange, 0-60000 (default: 200)
  --timeout-ms <ms>         Per-request timeout in ms, 500-60000 (default: 8000)
  --format <fmt>            Output format: table | json | csv | markdown (default: table)
  --summary                 Include regional analytics summary (reachability, median p50, spread)
  --max-p95-ms <ms>         Optional SLO budget: exit with code 3 if any exchange p95 exceeds <ms>
  --min-success-pct <pct>   Optional SLO budget: exit with code 3 if success rate is below <pct> (0-100)
  -v, --version             Print version and exit
  -h, --help                Show this help message
`);
}

function parseIntegerArg(raw: string, flag: string): number {
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new ValidationError(`${flag} expects an integer, got "${raw}".`);
  }
  return Number.parseInt(raw, 10);
}

export async function runCli(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  let base = 'BTC';
  let quote = 'USDT';
  let exchanges: ExchangeId[] | undefined;
  let rounds = 3;
  let warmup = false;
  let delayMs = 200;
  let timeoutMs = 8000;
  let format: OutputFormat = 'table';
  let includeSummary = false;
  let maxP95Ms: number | undefined;
  let minSuccessRatePct: number | undefined;

  const nextValue = (i: number, flag: string, inline?: string): { value: string; nextIdx: number } => {
    if (inline !== undefined) {
      if (inline.length === 0) throw new ValidationError(`Missing value for ${flag}.`);
      return { value: inline, nextIdx: i };
    }
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('-')) {
      throw new ValidationError(`Missing value for ${flag}.`);
    }
    return { value: val, nextIdx: i + 1 };
  };

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const eq = raw.indexOf('=');
    const flag = eq >= 0 ? raw.slice(0, eq) : raw;
    const inline = eq >= 0 ? raw.slice(eq + 1) : undefined;

    if (flag === '-h' || flag === '--help') {
      printHelp();
      return;
    } else if (flag === '-v' || flag === '--version') {
      console.log(readPackageVersion());
      return;
    } else if (flag === '--symbol' || flag === '--base') {
      const res = nextValue(i, flag, inline);
      base = res.value;
      i = res.nextIdx;
    } else if (flag === '--quote') {
      const res = nextValue(i, flag, inline);
      quote = res.value;
      i = res.nextIdx;
    } else if (flag === '--exchanges') {
      const res = nextValue(i, flag, inline);
      const parts = res.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length === 0) {
        throw new ValidationError('--exchanges cannot be empty.');
      }
      exchanges = validateExchanges(parts);
      i = res.nextIdx;
    } else if (flag === '--rounds') {
      const res = nextValue(i, flag, inline);
      rounds = parseIntegerArg(res.value, '--rounds');
      i = res.nextIdx;
    } else if (flag === '--warmup') {
      if (inline !== undefined) {
        throw new ValidationError('--warmup does not take a value.');
      }
      warmup = true;
    } else if (flag === '--summary') {
      if (inline !== undefined) {
        throw new ValidationError('--summary does not take a value.');
      }
      includeSummary = true;
    } else if (flag === '--delay-ms') {
      const res = nextValue(i, flag, inline);
      delayMs = parseIntegerArg(res.value, '--delay-ms');
      i = res.nextIdx;
    } else if (flag === '--timeout-ms') {
      const res = nextValue(i, flag, inline);
      timeoutMs = parseIntegerArg(res.value, '--timeout-ms');
      i = res.nextIdx;
    } else if (flag === '--max-p95-ms') {
      const res = nextValue(i, flag, inline);
      maxP95Ms = validateIntRange(parseIntegerArg(res.value, '--max-p95-ms'), 0, 1, 60_000, '--max-p95-ms');
      i = res.nextIdx;
    } else if (flag === '--min-success-pct') {
      const res = nextValue(i, flag, inline);
      minSuccessRatePct = validateIntRange(
        parseIntegerArg(res.value, '--min-success-pct'),
        0,
        0,
        100,
        '--min-success-pct',
      );
      i = res.nextIdx;
    } else if (flag === '--format') {
      const res = nextValue(i, flag, inline);
      const f = res.value.toLowerCase();
      if (f !== 'table' && f !== 'json' && f !== 'csv' && f !== 'markdown') {
        throw new ValidationError(`Unsupported format "${f}". Use table, json, csv, or markdown.`);
      }
      format = f;
      i = res.nextIdx;
    } else {
      throw new ValidationError(`Unknown argument: ${raw}`);
    }
  }

  const controller = new AbortController();
  const onSignal = () => controller.abort();
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    const report = await benchmarkExchanges({
      base,
      quote,
      exchanges,
      rounds,
      warmup,
      delayMs,
      timeoutMs,
      signal: controller.signal,
    });

    const summary = includeSummary ? summariseBenchmarkReport(report) : undefined;
    const slo =
      maxP95Ms !== undefined || minSuccessRatePct !== undefined
        ? evaluateLatencySlo(report, { maxP95Ms, minSuccessRatePct })
        : undefined;

    if (format === 'json') {
      console.log(
        JSON.stringify(
          summary || slo
            ? { ...report, ...(summary ? { summary } : {}), ...(slo ? { slo } : {}) }
            : report,
          null,
          2,
        ),
      );
    } else if (format === 'csv') {
      console.log(formatCsv(report));
    } else if (format === 'markdown') {
      console.log(formatMarkdown(report));
      if (summary) {
        console.log('\n```text\n' + formatSummary(summary) + '\n```');
      }
    } else {
      console.log(formatTable(report));
      if (summary) {
        console.log('\n' + formatSummary(summary));
      }
    }

    if (slo && !slo.passed) {
      for (const v of slo.violations) {
        console.error(`SLO violation: ${v.message}`);
      }
      process.exitCode = 3;
    }
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}

function isDirectEntry(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isDirectEntry()) {
  runCli().catch((err) => {
    const isUsage = err instanceof ValidationError;
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(isUsage ? 2 : 1);
  });
}
