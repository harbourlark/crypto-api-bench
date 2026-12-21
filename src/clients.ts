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

import type { ExchangeId } from './types.js';

export interface ExchangeClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CoinbaseClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const cache: Partial<ExchangeClientMap> = {};

function createClient<K extends ExchangeId>(exchange: K): ExchangeClientMap[K] {
  switch (exchange) {
    case 'hyperliquid':
      return new HyperliquidClient() as ExchangeClientMap[K];
    case 'binance':
      return new BinanceClient() as ExchangeClientMap[K];
    case 'bybit':
      return new BybitClient() as ExchangeClientMap[K];
    case 'okx':
      return new OkxClient() as ExchangeClientMap[K];
    case 'bitget':
      return new BitgetClient() as ExchangeClientMap[K];
    case 'kucoin':
      return new KucoinSpotClient() as ExchangeClientMap[K];
    case 'gateio':
      return new GateClient() as ExchangeClientMap[K];
    case 'coinbase':
      return new CoinbaseClient() as ExchangeClientMap[K];
    case 'kraken':
      return new KrakenSpotClient() as ExchangeClientMap[K];
    case 'htx':
      return new HtxSpotClient() as ExchangeClientMap[K];
  }
}

export function getExchangeClient<K extends ExchangeId>(exchange: K): ExchangeClientMap[K] {
  const existing = cache[exchange];
  if (existing) return existing;
  const created = createClient(exchange);
  cache[exchange] = created;
  return created;
}

export function clearClientCache(): void {
  for (const key of Object.keys(cache) as ExchangeId[]) {
    delete cache[key];
  }
}
