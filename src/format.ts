import type { BenchmarkReport, ExchangeBenchmarkResult } from './types.js';

function fmtMs(v: number | null): string {
  return v === null ? '-' : `${v.toFixed(1)} ms`;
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
  const header = 'exchange,symbol,rounds,succeeded,failed,success_rate_pct,min_ms,p50_ms,p95_ms,max_ms,avg_ms,last_mid_price,last_error';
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
