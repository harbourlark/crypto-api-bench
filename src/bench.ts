import { performance } from 'node:perf_hooks';
import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient as CoinbaseClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';

import {
  ALL_EXCHANGES,
  type BenchmarkOptions,
  type BenchmarkReport,
  type ExchangeBenchmarkResult,
  type ExchangeId,
  type ProbeSample,
} from './types.js';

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
  const b = base.toUpperCase();
  const q = quote.toUpperCase();

  switch (exchange) {
    case 'hyperliquid': {
      const client = new HyperliquidClient();
      return {
        symbol: `${b}-PERP`,
        call: async () => {
          const book = await client.getOrderBook({ coin: b });
          if (!book?.levels?.[0]?.[0] || !book?.levels?.[1]?.[0]) {
            throw new Error(`Empty orderbook for ${b}`);
          }
          return midFromTop(Number(book.levels[0][0].px), Number(book.levels[1][0].px));
        },
      };
    }
    case 'binance': {
      const client = new BinanceClient();
      const symbol = `${b}${q}`;
      return {
        symbol,
        call: async () => {
          const book = await client.getOrderBook({ symbol, limit: 5 });
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'bybit': {
      const client = new BybitClient();
      const symbol = `${b}${q}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getOrderbook({ category: 'spot', symbol, limit: 5 });
          return midFromTop(Number(res.result.b[0][0]), Number(res.result.a[0][0]));
        },
      };
    }
    case 'okx': {
      const client = new OkxClient();
      const instId = `${b}-${q}`;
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
      const client = new BitgetClient();
      const symbol = `${b}${q}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getSpotOrderBookDepth({ symbol, limit: '5' });
          return midFromTop(Number(res.data.bids[0][0]), Number(res.data.asks[0][0]));
        },
      };
    }
    case 'kucoin': {
      const client = new KucoinSpotClient();
      const symbol = `${b}-${q}`;
      return {
        symbol,
        call: async () => {
          const res = await client.getOrderBookLevel20({ symbol });
          return midFromTop(Number(res.data.bids[0][0]), Number(res.data.asks[0][0]));
        },
      };
    }
    case 'gateio': {
      const client = new GateClient();
      const pair = `${b}_${q}`;
      return {
        symbol: pair,
        call: async () => {
          const book = await client.getSpotOrderBook({ currency_pair: pair, limit: 5 });
          return midFromTop(Number(book.bids[0][0]), Number(book.asks[0][0]));
        },
      };
    }
    case 'coinbase': {
      const client = new CoinbaseClient();
      const cbQuote = q === 'USDT' ? 'USD' : q;
      const productId = `${b}-${cbQuote}`;
      return {
        symbol: productId,
        call: async () => {
          const res = await client.getPublicProductBook({ product_id: productId, limit: 5 });
          return midFromTop(Number(res.pricebook.bids[0].price), Number(res.pricebook.asks[0].price));
        },
      };
    }
    case 'kraken': {
      const client = new KrakenSpotClient();
      const krakenQuote = q === 'USDT' ? 'USD' : q;
      const pair = `${b}${krakenQuote}`;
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
      const client = new HtxSpotClient();
      const symbol = `${b}${q}`.toLowerCase();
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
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
  const base = (options.base ?? 'BTC').toUpperCase();
  const quote = (options.quote ?? 'USDT').toUpperCase();
  const rounds = Math.max(1, options.rounds ?? 3);
  const warmup = options.warmup ?? false;
  const delayMs = Math.max(0, options.delayMs ?? 200);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 8000);

  const probe = createProbe(exchange, base, quote);

  if (warmup) {
    try {
      await withTimeout(probe.call(), timeoutMs);
    } catch {
      // Warmup failures are ignored; measured rounds capture reachability.
    }
    if (delayMs > 0) await sleep(delayMs);
  }

  const samples: ProbeSample[] = [];
  for (let round = 1; round <= rounds; round++) {
    const start = performance.now();
    try {
      const midPrice = await withTimeout(probe.call(), timeoutMs);
      const latencyMs = roundMs(performance.now() - start);
      samples.push({ round, ok: true, latencyMs, midPrice });
    } catch (err) {
      const latencyMs = roundMs(performance.now() - start);
      samples.push({ round, ok: false, latencyMs, error: formatError(err) });
    }
    if (round < rounds && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  const okSamples = samples.filter((s) => s.ok);
  const latencies = okSamples.map((s) => s.latencyMs).sort((a, b) => a - b);
  const lastOk = okSamples[okSamples.length - 1];
  const lastErr = [...samples].reverse().find((s) => !s.ok)?.error;

  return {
    exchange,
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
  const base = (options.base ?? 'BTC').toUpperCase();
  const quote = (options.quote ?? 'USDT').toUpperCase();
  const rounds = Math.max(1, options.rounds ?? 3);
  const warmup = options.warmup ?? false;
  const exchanges =
    options.exchanges && options.exchanges.length > 0 ? options.exchanges : [...ALL_EXCHANGES];

  const results = await Promise.all(
    exchanges.map((ex) =>
      benchmarkExchange(ex, {
        base,
        quote,
        rounds,
        warmup,
        delayMs: options.delayMs,
        timeoutMs: options.timeoutMs,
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
