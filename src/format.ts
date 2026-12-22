import type { BenchmarkComparison, BenchmarkSummary } from './analytics.js';
import type { BenchmarkReport, ExchangeBenchmarkResult } from './types.js';

function fmtMs(v: number | null): string {
  return v === null ? '-' : `${v.toFixed(1)} ms`;
}

function fmtDeltaMs(v: number | null): string {
  if (v === null) return '-';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)} ms`;
}

function fmtPrice(v: number | null): string {
  if (v === null) return '-';
  return v >= 100 ? v.toFixed(2) : v.toFixed(4);
}

function statusText(r: ExchangeBenchmarkResult): string {
  if (r.succeeded === r.rounds) return `OK (${r.succeeded}/${r.rounds})`;
  if (r.succeeded === 0) return `FAIL (${r.lastError?.slice(0, 38) ?? 'error'})`;
  return `PARTIAL (${r.succeeded}/${r.rounds})`;
}

export function formatTable(report: BenchmarkReport): string {
  const headers = ['Exchange', 'Symbol', 'p50', 'p95', 'Min', 'Max', 'Mid', 'Status'];
  const rows = report.results.map((r) => [
    r.exchange,
    r.symbol,
    fmtMs(r.p50Ms),
    fmtMs(r.p95Ms),
    fmtMs(r.minMs),
    fmtMs(r.maxMs),
    fmtPrice(r.lastMidPrice),
    statusText(r),
  ]);

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => row[i].length)),
  );

  const line = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join('  ');
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');

  return [
    `REST API Latency Benchmark (${report.base}/${report.quote}, rounds=${report.rounds}, warmup=${report.warmup})`,
    `Completed: ${report.completedAt}`,
    '',
    line(headers),
    sep,
    ...rows.map(line),
  ].join('\n');
}

export function formatMarkdown(report: BenchmarkReport): string {
  const lines = [
    `### REST API Latency Benchmark (${report.base}/${report.quote}, rounds=${report.rounds}, warmup=${report.warmup})`,
    '',
    '| Exchange | Symbol | p50 | p95 | Min | Max | Mid | Status |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
    ...report.results.map(
      (r) =>
        `| ${r.exchange} | ${r.symbol} | ${fmtMs(r.p50Ms)} | ${fmtMs(r.p95Ms)} | ${fmtMs(r.minMs)} | ${fmtMs(r.maxMs)} | ${fmtPrice(r.lastMidPrice)} | ${statusText(r)} |`,
    ),
  ];
  return lines.join('\n');
}

export function formatCsv(report: BenchmarkReport): string {
  const header =
    'exchange,symbol,rounds,succeeded,failed,success_rate_pct,min_ms,p50_ms,p95_ms,max_ms,avg_ms,last_mid_price,last_error';
  const rows = report.results.map((r) =>
    [
      r.exchange,
      r.symbol,
      r.rounds,
      r.succeeded,
      r.failed,
      r.successRatePct,
      r.minMs ?? '',
      r.p50Ms ?? '',
      r.p95Ms ?? '',
      r.maxMs ?? '',
      r.avgMs ?? '',
      r.lastMidPrice ?? '',
      r.lastError ? `"${r.lastError.replace(/"/g, '""')}"` : '',
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

export function formatSummary(summary: BenchmarkSummary): string {
  const fastest = summary.fastestExchange
    ? `${summary.fastestExchange.exchange} (${fmtMs(summary.fastestExchange.p50Ms)} p50)`
    : '-';
  const slowest = summary.slowestReachableExchange
    ? `${summary.slowestReachableExchange.exchange} (${fmtMs(summary.slowestReachableExchange.p50Ms)} p50)`
    : '-';
  const spread =
    summary.midPriceSpreadBps !== null
      ? `${summary.midPriceSpreadBps.toFixed(2)} bps (${summary.midPriceSpreadPct?.toFixed(4) ?? '0'}%)`
      : '-';

  return [
    `Region Summary (${summary.base}/${summary.quote}):`,
    `  Reachable:  ${summary.reachableExchanges}/${summary.totalExchanges} (healthy=${summary.healthyExchanges}, degraded=${summary.degradedExchanges}, geo-blocked=${summary.geoBlockedExchanges}, timeout=${summary.timeoutExchanges}, unreachable=${summary.unreachableExchanges})`,
    `  Fastest:    ${fastest}`,
    `  Slowest:    ${slowest}`,
    `  Median p50: ${fmtMs(summary.medianP50Ms)}`,
    `  Mid spread: ${spread}`,
  ].join('\n');
}

export function formatComparison(comparison: BenchmarkComparison): string {
  const headers = ['Exchange', 'Base p50', 'Cand p50', 'Delta p50', 'Delta p95', 'Faster'];
  const rows = comparison.rows.map((r) => [
    r.exchange,
    fmtMs(r.baselineP50Ms),
    fmtMs(r.candidateP50Ms),
    fmtDeltaMs(r.p50DeltaMs),
    fmtDeltaMs(r.p95DeltaMs),
    r.faster,
  ]);

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => row[i].length)),
  );
  const line = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join('  ');
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');

  return [
    `Benchmark Comparison (${comparison.base}/${comparison.quote}): candidate wins=${comparison.candidateWins}, baseline wins=${comparison.baselineWins}, ties=${comparison.ties}`,
    '',
    line(headers),
    sep,
    ...rows.map(line),
  ].join('\n');
}
