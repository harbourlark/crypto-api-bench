import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import {
  ALL_EXCHANGES,
  ValidationError,
  benchmarkExchanges,
  clearClientCache,
  formatCsv,
  formatMarkdown,
  formatTable,
  getExchangeClient,
} from './index.js';

async function main(): Promise<void> {
  // 1. Client cache reuse check
  clearClientCache();
  const hl1 = getExchangeClient('hyperliquid');
  const hl2 = getExchangeClient('hyperliquid');
  assert.equal(hl1, hl2, 'getExchangeClient should return the cached instance');

  // 2. Validation checks
  await assert.rejects(
    () => benchmarkExchanges({ exchanges: ['unknown-ex' as never] }),
    ValidationError,
    'Unknown exchange must reject with ValidationError',
  );
  await assert.rejects(
    () => benchmarkExchanges({ rounds: 0 }),
    ValidationError,
    'rounds=0 must reject with ValidationError',
  );
  await assert.rejects(
    () => benchmarkExchanges({ timeoutMs: 100 }),
    ValidationError,
    'timeoutMs=100 must reject with ValidationError',
  );
  await assert.rejects(
    () => benchmarkExchanges({ base: 'BTC/USDT!' }),
    ValidationError,
    'Invalid base symbol must reject with ValidationError',
  );

  // 3. Live zero-key mainnet benchmark across Hyperliquid, OKX, and Kraken (with deduplication)
  const report = await benchmarkExchanges({
    base: 'BTC',
    quote: 'USDT',
    exchanges: ['hyperliquid', 'okx', 'kraken', 'hyperliquid'],
    rounds: 1,
    delayMs: 0,
    timeoutMs: 8000,
  });

  assert.equal(report.results.length, 3, 'Duplicate exchanges should be deduplicated');
  const hl = report.results.find((r) => r.exchange === 'hyperliquid');
  assert.ok(hl && hl.succeeded === 1 && hl.p50Ms !== null && hl.lastMidPrice !== null && hl.lastMidPrice > 0, 'Hyperliquid live probe must succeed');
  const okCount = report.results.filter((r) => r.succeeded === 1).length;
  assert.ok(okCount >= 2, `Expected at least 2/3 live mainnet probes to succeed, got ${okCount}`);

  // 4. Formatter checks
  const table = formatTable(report);
  const md = formatMarkdown(report);
  const csv = formatCsv(report);
  assert.ok(table.includes('hyperliquid'), 'Table output must contain hyperliquid');
  assert.ok(md.includes('| hyperliquid |'), 'Markdown output must contain hyperliquid row');
  assert.ok(csv.startsWith('exchange,symbol,rounds,'), 'CSV output must include header');

  // 5. All-10 exchange probe check (tolerates regional geo-blocks on CEXs while verifying all 10 run cleanly)
  const fullReport = await benchmarkExchanges({
    base: 'ETH',
    quote: 'USDT',
    rounds: 1,
    delayMs: 0,
    timeoutMs: 8000,
  });
  assert.equal(fullReport.results.length, ALL_EXCHANGES.length, 'All 10 active exchanges must be probed');
  const fullOk = fullReport.results.filter((r) => r.succeeded === 1).length;
  assert.ok(fullOk >= 4, `Expected at least 4/10 exchanges reachable from this region, got ${fullOk}`);

  // 6. CLI checks (--version, --help, exit code 2 on bad flag)
  const cliPath = resolve('dist/cli.js');
  const versionOut = execFileSync(process.execPath, [cliPath, '--version'], { encoding: 'utf8' }).trim();
  assert.match(versionOut, /^\d+\.\d+\.\d+$/, '--version must print semver');

  const helpOut = execFileSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.ok(helpOut.includes('crypto-api-bench'), '--help must print usage');

  let badExitCode = 0;
  try {
    execFileSync(process.execPath, [cliPath, '--bogus-flag'], { stdio: 'pipe' });
  } catch (err) {
    badExitCode = (err as { status?: number }).status ?? 1;
  }
  assert.equal(badExitCode, 2, 'Invalid CLI flag must exit with code 2');

  console.log(
    `SMOKE PASS: core=3/3 (live ok=${okCount}/3, HL p50=${hl.p50Ms}ms mid=${hl.lastMidPrice}), full=10/10 probed (reachable=${fullOk}/10), formatters=3/3, validation=4/4, cli=3/3 (v${versionOut})`,
  );
}

main().catch((err) => {
  console.error('SMOKE FAIL:', err);
  process.exit(1);
});
