export const ALL_EXCHANGES = [
  'hyperliquid',
  'binance',
  'bybit',
  'okx',
  'bitget',
  'kucoin',
  'gateio',
  'coinbase',
  'kraken',
  'htx',
] as const;

export type ExchangeId = (typeof ALL_EXCHANGES)[number];

export interface ProbeSample {
  round: number;
  ok: boolean;
  latencyMs: number;
  midPrice?: number;
  error?: string;
}

export interface ExchangeBenchmarkResult {
  exchange: ExchangeId;
  symbol: string;
  rounds: number;
  succeeded: number;
  failed: number;
  successRatePct: number;
  minMs: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  avgMs: number | null;
  lastMidPrice: number | null;
  lastError?: string;
  samples: ProbeSample[];
}

export interface BenchmarkOptions {
  base?: string;
  quote?: string;
  exchanges?: ExchangeId[];
  rounds?: number;
  warmup?: boolean;
  delayMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface BenchmarkReport {
  startedAt: string;
  completedAt: string;
  base: string;
  quote: string;
  rounds: number;
  warmup: boolean;
  results: ExchangeBenchmarkResult[];
}
