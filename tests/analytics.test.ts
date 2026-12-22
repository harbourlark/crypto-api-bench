import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyReachability,
  compareBenchmarkReports,
  computeLatencyDistribution,
  evaluateLatencySlo,
  summariseBenchmarkReport,
} from '../src/analytics.js';
import { formatComparison, formatSummary } from '../src/format.js';
import type { BenchmarkReport, ExchangeBenchmarkResult } from '../src/types.js';

function makeResult(
  overrides: Partial<ExchangeBenchmarkResult> & Pick<ExchangeBenchmarkResult, 'exchange' | 'symbol'>,
): ExchangeBenchmarkResult {
  const samples = overrides.samples ?? [
    { round: 1, ok: true, latencyMs: 40, midPrice: 100_000 },
    { round: 2, ok: true, latencyMs: 50, midPrice: 100_010 },
    { round: 3, ok: true, latencyMs: 60, midPrice: 100_005 },
  ];
  return {
    rounds: samples.length,
    succeeded: samples.filter((s) => s.ok).length,
    failed: samples.filter((s) => !s.ok).length,
    successRatePct: 100,
    minMs: 40,
    p50Ms: 50,
    p95Ms: 60,
    maxMs: 60,
    avgMs: 50,
    lastMidPrice: 100_005,
    samples,
    ...overrides,
  };
}

test('computeLatencyDistribution computes percentiles, stdDev, jitter, and tailRatio', () => {
  const dist = computeLatencyDistribution([
    { round: 1, ok: true, latencyMs: 20 },
    { round: 2, ok: true, latencyMs: 40 },
    { round: 3, ok: true, latencyMs: 30 },
    { round: 4, ok: true, latencyMs: 50 },
    { round: 5, ok: false, latencyMs: 8000, error: 'Timed out after 8000ms' },
  ]);

  assert.equal(dist.sampleCount, 5);
  assert.equal(dist.succeeded, 4);
  assert.equal(dist.failed, 1);
  assert.equal(dist.successRatePct, 80);
  assert.equal(dist.minMs, 20);
  assert.equal(dist.p50Ms, 30);
  assert.equal(dist.p95Ms, 50);
  assert.equal(dist.p99Ms, 50);
  assert.equal(dist.maxMs, 50);
  assert.equal(dist.avgMs, 35);
  assert.equal(dist.stdDevMs, 11.2);
  // Chronological diffs: |40-20|=20, |30-40|=10, |50-30|=20 -> avg 16.7
  assert.equal(dist.jitterMs, 16.7);
  assert.equal(dist.tailRatio, 1.67);
});

test('computeLatencyDistribution returns nulls when all probes fail', () => {
  const dist = computeLatencyDistribution([
    { round: 1, ok: false, latencyMs: 120, error: 'HTTP 451 restricted location' },
  ]);
  assert.equal(dist.succeeded, 0);
  assert.equal(dist.successRatePct, 0);
  assert.equal(dist.p50Ms, null);
  assert.equal(dist.jitterMs, null);
  assert.equal(dist.tailRatio, null);
});

test('classifyReachability distinguishes healthy, degraded, geo-blocked, timeout, and unreachable', () => {
  assert.equal(
    classifyReachability(makeResult({ exchange: 'hyperliquid', symbol: 'BTC-PERP' })),
    'healthy',
  );
  assert.equal(
    classifyReachability(
      makeResult({
        exchange: 'okx',
        symbol: 'BTC-USDT',
        rounds: 3,
        succeeded: 2,
        failed: 1,
        successRatePct: 66.7,
      }),
    ),
    'degraded',
  );
  assert.equal(
    classifyReachability(
      makeResult({
        exchange: 'binance',
        symbol: 'BTCUSDT',
        rounds: 2,
        succeeded: 0,
        failed: 2,
        successRatePct: 0,
        p50Ms: null,
        p95Ms: null,
        lastMidPrice: null,
        lastError: 'Request failed with status code 451: Service unavailable from a restricted location',
        samples: [{ round: 1, ok: false, latencyMs: 100, error: 'HTTP 451' }],
      }),
    ),
    'geo-blocked',
  );
  assert.equal(
    classifyReachability(
      makeResult({
        exchange: 'kucoin',
        symbol: 'BTC-USDT',
        rounds: 2,
        succeeded: 0,
        failed: 2,
        successRatePct: 0,
        p50Ms: null,
        p95Ms: null,
        lastMidPrice: null,
        lastError: 'Timed out after 8000ms',
        samples: [{ round: 1, ok: false, latencyMs: 8000, error: 'Timed out after 8000ms' }],
      }),
    ),
    'timeout',
  );
  assert.equal(
    classifyReachability(
      makeResult({
        exchange: 'htx',
        symbol: 'BTCUSDT',
        rounds: 1,
        succeeded: 0,
        failed: 1,
        successRatePct: 0,
        p50Ms: null,
        p95Ms: null,
        lastMidPrice: null,
        lastError: 'ENOTFOUND api.huobi.pro',
        samples: [{ round: 1, ok: false, latencyMs: 15, error: 'ENOTFOUND api.huobi.pro' }],
      }),
    ),
    'unreachable',
  );
});

test('summariseBenchmarkReport aggregates reachability, fastest/slowest, and cross-exchange mid spread', () => {
  const report: BenchmarkReport = {
    startedAt: '2026-12-22T04:00:00.000Z',
    completedAt: '2026-12-22T04:00:02.000Z',
    base: 'BTC',
    quote: 'USDT',
    rounds: 3,
    warmup: true,
    results: [
      makeResult({
        exchange: 'hyperliquid',
        symbol: 'BTC-PERP',
        p50Ms: 35,
        lastMidPrice: 100_000,
        samples: [
          { round: 1, ok: true, latencyMs: 30, midPrice: 100_000 },
          { round: 2, ok: true, latencyMs: 35, midPrice: 100_000 },
          { round: 3, ok: true, latencyMs: 40, midPrice: 100_000 },
        ],
      }),
      makeResult({
        exchange: 'kraken',
        symbol: 'BTCUSD',
        p50Ms: 90,
        lastMidPrice: 100_100,
        samples: [
          { round: 1, ok: true, latencyMs: 85, midPrice: 100_100 },
          { round: 2, ok: true, latencyMs: 90, midPrice: 100_100 },
          { round: 3, ok: true, latencyMs: 95, midPrice: 100_100 },
        ],
      }),
      makeResult({
        exchange: 'binance',
        symbol: 'BTCUSDT',
        rounds: 3,
        succeeded: 0,
        failed: 3,
        successRatePct: 0,
        minMs: null,
        p50Ms: null,
        p95Ms: null,
        maxMs: null,
        avgMs: null,
        lastMidPrice: null,
        lastError: 'HTTP 451 restricted region',
        samples: [{ round: 1, ok: false, latencyMs: 50, error: 'HTTP 451 restricted region' }],
      }),
    ],
  };

  const summary = summariseBenchmarkReport(report);
  assert.equal(summary.totalExchanges, 3);
  assert.equal(summary.reachableExchanges, 2);
  assert.equal(summary.healthyExchanges, 2);
  assert.equal(summary.geoBlockedExchanges, 1);
  assert.deepEqual(summary.fastestExchange, { exchange: 'hyperliquid', p50Ms: 35 });
  assert.deepEqual(summary.slowestReachableExchange, { exchange: 'kraken', p50Ms: 90 });
  assert.equal(summary.midPriceSpreadPct, 0.1);
  assert.equal(summary.midPriceSpreadBps, 10);
  assert.ok(formatSummary(summary).includes('hyperliquid (35.0 ms p50)'));
});

test('compareBenchmarkReports computes per-exchange deltas and win counts', () => {
  const baseline: BenchmarkReport = {
    startedAt: '2026-12-22T01:00:00.000Z',
    completedAt: '2026-12-22T01:00:01.000Z',
    base: 'ETH',
    quote: 'USDT',
    rounds: 3,
    warmup: true,
    results: [
      makeResult({ exchange: 'hyperliquid', symbol: 'ETH-PERP', p50Ms: 100, p95Ms: 130 }),
      makeResult({ exchange: 'okx', symbol: 'ETH-USDT', p50Ms: 80, p95Ms: 100 }),
      makeResult({ exchange: 'kraken', symbol: 'ETHUSD', p50Ms: 60, p95Ms: 70 }),
    ],
  };
  const candidate: BenchmarkReport = {
    ...baseline,
    completedAt: '2026-12-22T02:00:00.000Z',
    results: [
      makeResult({ exchange: 'hyperliquid', symbol: 'ETH-PERP', p50Ms: 50, p95Ms: 65 }),
      makeResult({ exchange: 'okx', symbol: 'ETH-USDT', p50Ms: 90, p95Ms: 110 }),
      makeResult({ exchange: 'kraken', symbol: 'ETHUSD', p50Ms: 60, p95Ms: 75 }),
    ],
  };

  const cmp = compareBenchmarkReports(baseline, candidate);
  assert.equal(cmp.comparedExchanges, 3);
  assert.equal(cmp.candidateWins, 1);
  assert.equal(cmp.baselineWins, 1);
  assert.equal(cmp.ties, 1);
  const hl = cmp.rows.find((r) => r.exchange === 'hyperliquid');
  assert.equal(hl?.p50DeltaMs, -50);
  assert.equal(hl?.p50DeltaPct, -50);
  assert.equal(hl?.faster, 'candidate');
  assert.ok(formatComparison(cmp).includes('candidate wins=1'));
});

test('evaluateLatencySlo detects p50, p95, successRatePct, and missing exchange violations', () => {
  const report: BenchmarkReport = {
    startedAt: '2026-12-22T04:00:00.000Z',
    completedAt: '2026-12-22T04:00:01.000Z',
    base: 'BTC',
    quote: 'USDT',
    rounds: 2,
    warmup: false,
    results: [
      makeResult({ exchange: 'hyperliquid', symbol: 'BTC-PERP', p50Ms: 45, p95Ms: 60, successRatePct: 100 }),
      makeResult({ exchange: 'okx', symbol: 'BTC-USDT', p50Ms: 250, p95Ms: 400, successRatePct: 50 }),
    ],
  };

  const passing = evaluateLatencySlo(report, {
    requiredExchanges: ['hyperliquid'],
    maxP50Ms: 100,
    maxP95Ms: 150,
    minSuccessRatePct: 100,
  });
  assert.equal(passing.passed, true);
  assert.equal(passing.violations.length, 0);

  const failing = evaluateLatencySlo(report, {
    requiredExchanges: ['hyperliquid', 'okx', 'kraken'],
    maxP50Ms: 100,
    maxP95Ms: 200,
    minSuccessRatePct: 90,
  });
  assert.equal(failing.passed, false);
  assert.equal(failing.passedExchanges, 1);
  assert.equal(failing.failedExchanges, 2);
  assert.equal(failing.violations.length, 4);
  assert.ok(failing.violations.some((v) => v.exchange === 'kraken' && v.metric === 'missing'));
  assert.ok(failing.violations.some((v) => v.exchange === 'okx' && v.metric === 'p95Ms'));
});
