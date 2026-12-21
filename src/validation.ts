import { ALL_EXCHANGES, type ExchangeId } from './types.js';

const EXCHANGE_SET = new Set<string>(ALL_EXCHANGES);
const ASSET_RE = /^[A-Z0-9]{2,12}$/;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function validateAsset(value: string | undefined, fallback: string, label: string): string {
  const cleaned = (value ?? fallback).trim().toUpperCase();
  if (!ASSET_RE.test(cleaned)) {
    throw new ValidationError(
      `Invalid ${label}: "${value ?? ''}". Use 2 to 12 uppercase letters or digits (for example BTC, ETH, USDT).`,
    );
  }
  return cleaned;
}

export function validateExchange(exchange: string): ExchangeId {
  const cleaned = exchange.trim().toLowerCase();
  if (!EXCHANGE_SET.has(cleaned)) {
    throw new ValidationError(
      `Unknown exchange "${exchange}". Valid exchanges: ${ALL_EXCHANGES.join(', ')}`,
    );
  }
  return cleaned as ExchangeId;
}

export function validateExchanges(exchanges?: readonly string[]): ExchangeId[] {
  if (!exchanges || exchanges.length === 0) {
    return [...ALL_EXCHANGES];
  }
  const seen = new Set<ExchangeId>();
  const result: ExchangeId[] = [];
  for (const raw of exchanges) {
    const id = validateExchange(raw);
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  if (result.length === 0) {
    throw new ValidationError('At least one exchange must be provided.');
  }
  return result;
}

export function validateIntRange(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
  label: string,
): number {
  const n = value ?? fallback;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`${label} must be an integer between ${min} and ${max} (got ${String(n)}).`);
  }
  return n;
}
