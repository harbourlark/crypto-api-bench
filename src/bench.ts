import { performance } from 'node:perf_hooks';

import { getExchangeClient } from './clients.js';
import {
  type BenchmarkOptions,
  type BenchmarkReport,
  type ExchangeBenchmarkResult,
  type ExchangeId,
  type ProbeSample,
} from './types.js';
import {
  validateAsset,
  validateExchange,
  validateExchanges,
  validateIntRange,
} from './validation.js';

interface ExchangeProbe {
  symbol: string;
  call: () => Promise<number>;
}

function midFromTop(bid: number, ask: number): number {
  if (!(bid > 0) || !(ask > 0)) {
    throw new Error('Invalid top-of-book prices returned');
  }
  return (bid + ask) / 2;
}

function createProbe(exchange: ExchangeId, base: string, quote: string): ExchangeProbe {
  switch (exchange) {
    case 'hyperliquid': {
      const client = getExchangeClient('hyperliquid');
      return {
        symbol: `${base}-PERP`,
        call: async () => {
          const book = await client.getOrderBook({ coin: base });
          if (!book?.levels?.[0]?.[0] || !book?.levels?.[1]?.[0]) {
            throw new Error(`Empty orderbook for ${base}`);
          }
          return midFromTop(Number(book.levels[0][0].px), Number(book.levels[1][0].px));
        },
      };
    }
    case 'binance': {
      const client = getExchangeClient('binance');
      const symbol = `${base}${quote}`;
      return {
        symbol,
        call: async () => {
          const book = await client.getOrderBook({ symbol, limit: 5 });
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'bybit': {
      const client = getExchangeClient('bybit');
      const symbol = `${base}${quote}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getOrderbook({ category: 'spot', symbol, limit: 5 });
          return midFromTop(Number(res.result.b[0][0]), Number(res.result.a[0][0]));
        },
      };
    }
    case 'okx': {
      const client = getExchangeClient('okx');
      const instId = `${base}-${quote}`;
      return {
        symbol: instId,
        call: async () => {
          const rows = await client.getOrderBook({ instId, sz: '5' });
          const book = rows[0];
          if (!book) throw new Error(`Empty orderbook for ${instId}`);
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'bitget': {
      const client = getExchangeClient('bitget');
      const symbol = `${base}${quote}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getSpotOrderBookDepth({ symbol, limit: '5' });
          return midFromTop(Number(res.data.bids[0][0]), Number(res.data.asks[0][0]));
        },
      };
    }
    case 'kucoin': {
      const client = getExchangeClient('kucoin');
      const symbol = `${base}-${quote}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getOrderBookLevel20({ symbol });
          return midFromTop(Number(res.data.bids[0][0]), Number(res.data.asks[0][0]));
        },
      };
    }
    case 'gateio': {
      const client = getExchangeClient('gateio');
      const pair = `${base}_${quote}`;
      return {
        symbol: pair,
        call: async () => {
          const book = await client.getSpotOrderBook({ currency_pair: pair, limit: 5 });
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'coinbase': {
      const client = getExchangeClient('coinbase');
      const cbQuote = quote === 'USDT' ? 'USD' : quote;
      const productId = `${base}-${cbQuote}`;
      return {
        symbol: productId,
        call: async () => {
          const res = await client.getPublicProductBook({ product_id: productId, limit: 5 });
          return midFromTop(Number(res.pricebook.bids[0].price), Number(res.pricebook.asks[0].price));
        },
      };
    }
    case 'kraken': {
      const client = getExchangeClient('kraken');
      const krakenQuote = quote === 'USDT' ? 'USD' : quote;
      const pair = `${base}${krakenQuote}`;
      return {
        symbol: pair,
        call: async () => {
          const res = await client.getOrderBook({ pair, count: 5 });
          const key = Object.keys(res.result)[0];
          if (!key) throw new Error(`Empty orderbook for ${pair}`);
          const book = res.result[key];
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'htx': {
      const client = getExchangeClient('htx');
      const symbol = `${base}${quote}`.toLowerCase();
      return {
        symbol: symbol.toUpperCase(),
        call: async () => {
          const res = await client.getMarketDepth({ symbol, type: 'step0', depth: 5 });
          return midFromTop(Number(res.tick.bids[0][0]), Number(res.tick.asks[0][0]));
        },
      };
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new Error('Aborted'));
  }
  let timer: NodeJS.Timeout | undefined;
  let onAbort: (() => void) | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs);
    if (signal) {
      onAbort = () => reject(new Error('Aborted'));
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
  return Promise.race([promise, guard]).finally(() => {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  });
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function roundMs(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === 'string') return rec.message;
    if (typeof rec.code === 'string' || typeof rec.code === 'number') return `code ${rec.code}`;
    try {
      return JSON.stringify(err).slice(0, 120);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

export async function benchmarkExchange(
  exchange: ExchangeId,
  options: Omit<BenchmarkOptions, 'exchanges'> = {},
): Promise<ExchangeBenchmarkResult> {
  const validExchange = validateExchange(exchange);
  const base = validateAsset(options.base, 'BTC', 'base');
  const quote = validateAsset(options.quote, 'USDT', 'quote');
  const rounds = validateIntRange(options.rounds, 3, 1, 50, 'rounds');
  const warmup = options.warmup ?? false;
  const delayMs = validateIntRange(options.delayMs, 200, 0, 60_000, 'delayMs');
  const timeoutMs = validateIntRange(options.timeoutMs, 8000, 500, 60_000, 'timeoutMs');
  const signal = options.signal;

  const probe = createProbe(validExchange, base, quote);

  if (warmup) {
    try {
      await withTimeout(probe.call(), timeoutMs, signal);
    } catch {
      // Warmup failures are ignored; measured rounds capture reachability.
    }
    if (delayMs > 0 && !signal?.aborted) {
      await sleep(delayMs, signal).catch(() => undefined);
    }
  }

  const samples: ProbeSample[] = [];
  for (let round = 1; round <= rounds; round++) {
    if (signal?.aborted) {
      samples.push({ round, ok: false, latencyMs: 0, error: 'Aborted' });
      continue;
    }
    const start = performance.now();
    try {
      const midPrice = await withTimeout(probe.call(), timeoutMs, signal);
      const latencyMs = roundMs(performance.now() - start);
      samples.push({ round, ok: true, latencyMs, midPrice });
    } catch (err) {
      const latencyMs = roundMs(performance.now() - start);
      samples.push({ round, ok: false, latencyMs, error: formatError(err) });
    }
    if (round < rounds && delayMs > 0 && !signal?.aborted) {
      await sleep(delayMs, signal).catch(() => undefined);
    }
  }

  const okSamples = samples.filter((s) => s.ok);
  const latencies = okSamples.map((s) => s.latencyMs).sort((a, b) => a - b);
  const lastOk = okSamples[okSamples.length - 1];
  const lastErr = [...samples].reverse().find((s) => !s.ok)?.error;

  return {
    exchange: validExchange,
    symbol: probe.symbol,
    rounds,
    succeeded: okSamples.length,
    failed: samples.length - okSamples.length,
    successRatePct: Math.round((okSamples.length / samples.length) * 1000) / 10,
    minMs: latencies.length > 0 ? latencies[0] : null,
    p50Ms: latencies.length > 0 ? percentile(latencies, 50) : null,
    p95Ms: latencies.length > 0 ? percentile(latencies, 95) : null,
    maxMs: latencies.length > 0 ? latencies[latencies.length - 1] : null,
    avgMs:
      latencies.length > 0
        ? roundMs(latencies.reduce((sum, v) => sum + v, 0) / latencies.length)
        : null,
    lastMidPrice: lastOk?.midPrice ?? null,
    lastError: lastErr,
    samples,
  };
}

export async function benchmarkExchanges(options: BenchmarkOptions = {}): Promise<BenchmarkReport> {
  const startedAt = new Date().toISOString();
  const base = validateAsset(options.base, 'BTC', 'base');
  const quote = validateAsset(options.quote, 'USDT', 'quote');
  const rounds = validateIntRange(options.rounds, 3, 1, 50, 'rounds');
  const warmup = options.warmup ?? false;
  const delayMs = validateIntRange(options.delayMs, 200, 0, 60_000, 'delayMs');
  const timeoutMs = validateIntRange(options.timeoutMs, 8000, 500, 60_000, 'timeoutMs');
  const exchanges = validateExchanges(options.exchanges);

  const results = await Promise.all(
    exchanges.map((ex) =>
      benchmarkExchange(ex, {
        base,
        quote,
        rounds,
        warmup,
        delayMs,
        timeoutMs,
        signal: options.signal,
      }),
    ),
  );

  results.sort((a, b) => {
    if (a.p50Ms === null && b.p50Ms === null) return a.exchange.localeCompare(b.exchange);
    if (a.p50Ms === null) return 1;
    if (b.p50Ms === null) return -1;
    return a.p50Ms - b.p50Ms;
  });

  return {
    startedAt,
    completedAt: new Date().toISOString(),
    base,
    quote,
    rounds,
    warmup,
    results,
  };
}
