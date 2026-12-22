import type {
  BenchmarkReport,
  ExchangeBenchmarkResult,
  ExchangeId,
  ProbeSample,
} from './types.js';

export type ReachabilityStatus =
  | 'healthy'
  | 'degraded'
  | 'geo-blocked'
  | 'timeout'
  | 'unreachable';

export interface LatencyDistribution {
  sampleCount: number;
  succeeded: number;
  failed: number;
  successRatePct: number;
  minMs: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  maxMs: number | null;
  avgMs: number | null;
  stdDevMs: number | null;
  jitterMs: number | null;
  tailRatio: number | null;
}

export interface ExchangeAnalyticsSummary {
  exchange: ExchangeId;
  symbol: string;
  reachability: ReachabilityStatus;
  distribution: LatencyDistribution;
  lastMidPrice: number | null;
  lastError?: string;
}

export interface BenchmarkSummary {
  base: string;
  quote: string;
  rounds: number;
  warmup: boolean;
  totalExchanges: number;
  reachableExchanges: number;
  healthyExchanges: number;
  degradedExchanges: number;
  geoBlockedExchanges: number;
  timeoutExchanges: number;
  unreachableExchanges: number;
  fastestExchange: { exchange: ExchangeId; p50Ms: number } | null;
  slowestReachableExchange: { exchange: ExchangeId; p50Ms: number } | null;
  medianP50Ms: number | null;
  minMidPrice: number | null;
  maxMidPrice: number | null;
  midPriceSpreadPct: number | null;
  midPriceSpreadBps: number | null;
  perExchange: ExchangeAnalyticsSummary[];
}

export interface ExchangeComparisonRow {
  exchange: ExchangeId;
  baselineP50Ms: number | null;
  candidateP50Ms: number | null;
  p50DeltaMs: number | null;
  p50DeltaPct: number | null;
  baselineP95Ms: number | null;
  candidateP95Ms: number | null;
  p95DeltaMs: number | null;
  baselineSuccessRatePct: number | null;
  candidateSuccessRatePct: number | null;
  successRateDeltaPct: number | null;
  faster: 'baseline' | 'candidate' | 'tie' | 'n/a';
}

export interface BenchmarkComparison {
  base: string;
  quote: string;
  baselineCompletedAt: string;
  candidateCompletedAt: string;
  comparedExchanges: number;
  baselineWins: number;
  candidateWins: number;
  ties: number;
  rows: ExchangeComparisonRow[];
}

export interface LatencySloThresholds {
  maxP50Ms?: number;
  maxP95Ms?: number;
  minSuccessRatePct?: number;
  requiredExchanges?: readonly ExchangeId[];
}

export interface LatencySloViolation {
  exchange: ExchangeId;
  metric: 'p50Ms' | 'p95Ms' | 'successRatePct' | 'missing';
  actual: number | null;
  threshold: number;
  message: string;
}

export interface LatencySloReport {
  passed: boolean;
  evaluatedExchanges: number;
  passedExchanges: number;
  failedExchanges: number;
  violations: LatencySloViolation[];
}

function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function percentileFromSorted(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function computeLatencyDistribution(samples: readonly ProbeSample[]): LatencyDistribution {
  const sampleCount = samples.length;
  const okSamples = samples.filter((s) => s.ok && Number.isFinite(s.latencyMs) && s.latencyMs >= 0);
  const succeeded = okSamples.length;
  const failed = sampleCount - succeeded;
  const successRatePct = sampleCount > 0 ? roundTo((succeeded / sampleCount) * 100, 1) : 0;

  if (succeeded === 0) {
    return {
      sampleCount,
      succeeded,
      failed,
      successRatePct,
      minMs: null,
      p50Ms: null,
      p95Ms: null,
      p99Ms: null,
      maxMs: null,
      avgMs: null,
      stdDevMs: null,
      jitterMs: null,
      tailRatio: null,
    };
  }

  const chronological = okSamples.map((s) => s.latencyMs);
  const sorted = [...chronological].sort((a, b) => a - b);
  const minMs = roundTo(sorted[0], 1);
  const p50Ms = roundTo(percentileFromSorted(sorted, 50), 1);
  const p95Ms = roundTo(percentileFromSorted(sorted, 95), 1);
  const p99Ms = roundTo(percentileFromSorted(sorted, 99), 1);
  const maxMs = roundTo(sorted[sorted.length - 1], 1);

  const mean = chronological.reduce((sum, v) => sum + v, 0) / succeeded;
  const avgMs = roundTo(mean, 1);

  const variance =
    chronological.reduce((sum, v) => sum + (v - mean) ** 2, 0) / succeeded;
  const stdDevMs = roundTo(Math.sqrt(variance), 1);

  let jitterMs: number | null = null;
  if (chronological.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < chronological.length; i++) {
      diffSum += Math.abs(chronological[i] - chronological[i - 1]);
    }
    jitterMs = roundTo(diffSum / (chronological.length - 1), 1);
  } else {
    jitterMs = 0;
  }

  const tailRatio = p50Ms > 0 ? roundTo(p95Ms / p50Ms, 2) : null;

  return {
    sampleCount,
    succeeded,
    failed,
    successRatePct,
    minMs,
    p50Ms,
    p95Ms,
    p99Ms,
    maxMs,
    avgMs,
    stdDevMs,
    jitterMs,
    tailRatio,
  };
}

const GEO_BLOCK_PATTERN =
  /\b(403|451)\b|restricted|geo[- ]?block|unavailable in your|eligibility|forbidden|cloudfront|access denied|region|jurisdiction/i;

const TIMEOUT_PATTERN = /timed out|timeout|etimedout|econnaborted|abort/i;

export function classifyReachability(result: ExchangeBenchmarkResult): ReachabilityStatus {
  if (result.rounds > 0 && result.succeeded === result.rounds) {
    return 'healthy';
  }
  if (result.succeeded > 0) {
    return 'degraded';
  }
  const err = result.lastError ?? result.samples.find((s) => !s.ok && s.error)?.error ?? '';
  if (GEO_BLOCK_PATTERN.test(err)) {
    return 'geo-blocked';
  }
  if (TIMEOUT_PATTERN.test(err)) {
    return 'timeout';
  }
  return 'unreachable';
}

export function summariseBenchmarkReport(report: BenchmarkReport): BenchmarkSummary {
  const perExchange: ExchangeAnalyticsSummary[] = report.results.map((result) => ({
    exchange: result.exchange,
    symbol: result.symbol,
    reachability: classifyReachability(result),
    distribution: computeLatencyDistribution(result.samples),
    lastMidPrice: result.lastMidPrice,
    lastError: result.lastError,
  }));

  let healthyExchanges = 0;
  let degradedExchanges = 0;
  let geoBlockedExchanges = 0;
  let timeoutExchanges = 0;
  let unreachableExchanges = 0;

  for (const row of perExchange) {
    switch (row.reachability) {
      case 'healthy':
        healthyExchanges++;
        break;
      case 'degraded':
        degradedExchanges++;
        break;
      case 'geo-blocked':
        geoBlockedExchanges++;
        break;
      case 'timeout':
        timeoutExchanges++;
        break;
      case 'unreachable':
        unreachableExchanges++;
        break;
    }
  }

  const reachableWithP50 = perExchange
    .filter((row) => row.distribution.p50Ms !== null)
    .sort((a, b) => (a.distribution.p50Ms as number) - (b.distribution.p50Ms as number));

  const fastestExchange =
    reachableWithP50.length > 0
      ? {
          exchange: reachableWithP50[0].exchange,
          p50Ms: reachableWithP50[0].distribution.p50Ms as number,
        }
      : null;

  const slowestReachableExchange =
    reachableWithP50.length > 0
      ? {
          exchange: reachableWithP50[reachableWithP50.length - 1].exchange,
          p50Ms: reachableWithP50[reachableWithP50.length - 1].distribution.p50Ms as number,
        }
      : null;

  const p50Values = reachableWithP50.map((r) => r.distribution.p50Ms as number);
  const medianP50Ms =
    p50Values.length > 0 ? roundTo(percentileFromSorted(p50Values, 50), 1) : null;

  const validMids = perExchange
    .map((r) => r.lastMidPrice)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);

  let minMidPrice: number | null = null;
  let maxMidPrice: number | null = null;
  let midPriceSpreadPct: number | null = null;
  let midPriceSpreadBps: number | null = null;

  if (validMids.length > 0) {
    minMidPrice = Math.min(...validMids);
    maxMidPrice = Math.max(...validMids);
    if (validMids.length >= 2 && minMidPrice > 0) {
      const pct = ((maxMidPrice - minMidPrice) / minMidPrice) * 100;
      midPriceSpreadPct = roundTo(pct, 4);
      midPriceSpreadBps = roundTo(pct * 100, 2);
    } else {
      midPriceSpreadPct = 0;
      midPriceSpreadBps = 0;
    }
  }

  return {
    base: report.base,
    quote: report.quote,
    rounds: report.rounds,
    warmup: report.warmup,
    totalExchanges: perExchange.length,
    reachableExchanges: healthyExchanges + degradedExchanges,
    healthyExchanges,
    degradedExchanges,
    geoBlockedExchanges,
    timeoutExchanges,
    unreachableExchanges,
    fastestExchange,
    slowestReachableExchange,
    medianP50Ms,
    minMidPrice,
    maxMidPrice,
    midPriceSpreadPct,
    midPriceSpreadBps,
    perExchange,
  };
}

export function compareBenchmarkReports(
  baseline: BenchmarkReport,
  candidate: BenchmarkReport,
): BenchmarkComparison {
  const baselineMap = new Map<ExchangeId, ExchangeBenchmarkResult>(
    baseline.results.map((r) => [r.exchange, r]),
  );
  const candidateMap = new Map<ExchangeId, ExchangeBenchmarkResult>(
    candidate.results.map((r) => [r.exchange, r]),
  );

  const exchanges = Array.from(
    new Set<ExchangeId>([...baselineMap.keys(), ...candidateMap.keys()]),
  ).sort((a, b) => a.localeCompare(b));

  let baselineWins = 0;
  let candidateWins = 0;
  let ties = 0;

  const rows: ExchangeComparisonRow[] = exchanges.map((exchange) => {
    const b = baselineMap.get(exchange);
    const c = candidateMap.get(exchange);
    const baselineP50Ms = b?.p50Ms ?? null;
    const candidateP50Ms = c?.p50Ms ?? null;
    const baselineP95Ms = b?.p95Ms ?? null;
    const candidateP95Ms = c?.p95Ms ?? null;
    const baselineSuccessRatePct = b?.successRatePct ?? null;
    const candidateSuccessRatePct = c?.successRatePct ?? null;

    const p50DeltaMs =
      baselineP50Ms !== null && candidateP50Ms !== null
        ? roundTo(candidateP50Ms - baselineP50Ms, 1)
        : null;
    const p50DeltaPct =
      baselineP50Ms !== null && candidateP50Ms !== null && baselineP50Ms > 0
        ? roundTo(((candidateP50Ms - baselineP50Ms) / baselineP50Ms) * 100, 1)
        : null;
    const p95DeltaMs =
      baselineP95Ms !== null && candidateP95Ms !== null
        ? roundTo(candidateP95Ms - baselineP95Ms, 1)
        : null;
    const successRateDeltaPct =
      baselineSuccessRatePct !== null && candidateSuccessRatePct !== null
        ? roundTo(candidateSuccessRatePct - baselineSuccessRatePct, 1)
        : null;

    let faster: ExchangeComparisonRow['faster'] = 'n/a';
    if (p50DeltaMs !== null) {
      if (Math.abs(p50DeltaMs) < 0.05) {
        faster = 'tie';
        ties++;
      } else if (p50DeltaMs < 0) {
        faster = 'candidate';
        candidateWins++;
      } else {
        faster = 'baseline';
        baselineWins++;
      }
    }

    return {
      exchange,
      baselineP50Ms,
      candidateP50Ms,
      p50DeltaMs,
      p50DeltaPct,
      baselineP95Ms,
      candidateP95Ms,
      p95DeltaMs,
      baselineSuccessRatePct,
      candidateSuccessRatePct,
      successRateDeltaPct,
      faster,
    };
  });

  return {
    base: candidate.base,
    quote: candidate.quote,
    baselineCompletedAt: baseline.completedAt,
    candidateCompletedAt: candidate.completedAt,
    comparedExchanges: rows.length,
    baselineWins,
    candidateWins,
    ties,
    rows,
  };
}

export function evaluateLatencySlo(
  report: BenchmarkReport,
  thresholds: LatencySloThresholds,
): LatencySloReport {
  const byExchange = new Map<ExchangeId, ExchangeBenchmarkResult>(
    report.results.map((r) => [r.exchange, r]),
  );

  const targets: ExchangeId[] =
    thresholds.requiredExchanges && thresholds.requiredExchanges.length > 0
      ? Array.from(new Set(thresholds.requiredExchanges))
      : report.results.map((r) => r.exchange);

  const violations: LatencySloViolation[] = [];
  const failedSet = new Set<ExchangeId>();

  for (const exchange of targets) {
    const result = byExchange.get(exchange);
    if (!result) {
      failedSet.add(exchange);
      violations.push({
        exchange,
        metric: 'missing',
        actual: null,
        threshold: 1,
        message: `${exchange}: missing from benchmark report`,
      });
      continue;
    }

    if (
      thresholds.minSuccessRatePct !== undefined &&
      result.successRatePct < thresholds.minSuccessRatePct
    ) {
      failedSet.add(exchange);
      violations.push({
        exchange,
        metric: 'successRatePct',
        actual: result.successRatePct,
        threshold: thresholds.minSuccessRatePct,
        message: `${exchange}: success rate ${result.successRatePct}% is below minimum ${thresholds.minSuccessRatePct}%`,
      });
    }

    if (thresholds.maxP50Ms !== undefined) {
      if (result.p50Ms === null || result.p50Ms > thresholds.maxP50Ms) {
        failedSet.add(exchange);
        violations.push({
          exchange,
          metric: 'p50Ms',
          actual: result.p50Ms,
          threshold: thresholds.maxP50Ms,
          message:
            result.p50Ms === null
              ? `${exchange}: no p50 latency recorded (limit ${thresholds.maxP50Ms} ms)`
              : `${exchange}: p50 ${result.p50Ms} ms exceeds limit ${thresholds.maxP50Ms} ms`,
        });
      }
    }

    if (thresholds.maxP95Ms !== undefined) {
      if (result.p95Ms === null || result.p95Ms > thresholds.maxP95Ms) {
        failedSet.add(exchange);
        violations.push({
          exchange,
          metric: 'p95Ms',
          actual: result.p95Ms,
          threshold: thresholds.maxP95Ms,
          message:
            result.p95Ms === null
              ? `${exchange}: no p95 latency recorded (limit ${thresholds.maxP95Ms} ms)`
              : `${exchange}: p95 ${result.p95Ms} ms exceeds limit ${thresholds.maxP95Ms} ms`,
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    evaluatedExchanges: targets.length,
    passedExchanges: targets.length - failedSet.size,
    failedExchanges: failedSet.size,
    violations,
  };
}
