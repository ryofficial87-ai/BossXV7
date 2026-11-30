import {fetchJsonWithTimeout} from './httpClient.ts';

export interface MarketTickerPayloadItem {
  pair: string;
  base: 'BOSSX' | 'BTC' | 'TRX' | 'SOL' | 'BNB' | 'ETH';
  quote: 'USDT';
  binanceSymbol: string | null;
  price: number | null;
  change24h: number | null;
  source: 'binance' | 'coingecko' | 'internal';
  note?: string;
}

export interface MarketPricesCache {
  updatedAtMs: number;
  provider: 'binance' | 'coingecko' | 'partial';
  tickers: MarketTickerPayloadItem[];
}

export interface MarketCandlePoint {
  timeMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketOrderBookLevel {
  price: number;
  amount: number;
  total: number;
}

export interface MarketPairDetailPayload {
  symbol: string;
  updatedAtMs: number;
  provider: 'binance' | 'coingecko';
  lastPrice: number | null;
  change24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  quoteVolume24h: number | null;
  bids: MarketOrderBookLevel[];
  asks: MarketOrderBookLevel[];
  candles: MarketCandlePoint[];
}

const MARKET_CACHE_TTL_MS = 2500;
let marketPricesCache: MarketPricesCache | null = null;
let inFlightPricesPromise: Promise<MarketPricesCache> | null = null;
const marketDetailCache = new Map<string, MarketPairDetailPayload>();
const inFlightDetailPromises = new Map<string, Promise<MarketPairDetailPayload>>();

const PAIR_ORDER: Array<{
  pair: string;
  base: MarketTickerPayloadItem['base'];
  binanceSymbol: string;
  cgId: string;
}> = [
  {pair: 'BTC/USDT', base: 'BTC', binanceSymbol: 'BTCUSDT', cgId: 'bitcoin'},
  {pair: 'TRX/USDT', base: 'TRX', binanceSymbol: 'TRXUSDT', cgId: 'tron'},
  {pair: 'SOL/USDT', base: 'SOL', binanceSymbol: 'SOLUSDT', cgId: 'solana'},
  {pair: 'BNB/USDT', base: 'BNB', binanceSymbol: 'BNBUSDT', cgId: 'binancecoin'},
  {pair: 'ETH/USDT', base: 'ETH', binanceSymbol: 'ETHUSDT', cgId: 'ethereum'},
];

const BOSSX_ITEM: MarketTickerPayloadItem = {
  pair: 'BOSSX/USDT',
  base: 'BOSSX',
  quote: 'USDT',
  binanceSymbol: null,
  price: null,
  change24h: null,
  source: 'internal',
  note: 'Internal Token (Pre-Listing)',
};

export const ALLOWED_SYMBOLS = new Set([
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'TRXUSDT',
]);

export const ALLOWED_INTERVALS = new Set([
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
  '1d',
  '3d',
  '1w',
]);

const CG_ID_MAP: Record<string, string> = {
  BTCUSDT: 'bitcoin',
  ETHUSDT: 'ethereum',
  SOLUSDT: 'solana',
  BNBUSDT: 'binancecoin',
  TRXUSDT: 'tron',
};

export async function fetchLiveMarketTickers(): Promise<MarketPricesCache> {
  const now = Date.now();
  if (
    marketPricesCache &&
    now - marketPricesCache.updatedAtMs < MARKET_CACHE_TTL_MS
  ) {
    return marketPricesCache;
  }

  if (inFlightPricesPromise) {
    return inFlightPricesPromise;
  }

  const work = (async (): Promise<MarketPricesCache> => {
    const fetchNow = Date.now();
    try {
      const symbolsParam = encodeURIComponent(
        JSON.stringify(PAIR_ORDER.map((item) => item.binanceSymbol))
      );
      const raw = (await fetchJsonWithTimeout(
        `https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`
      )) as Array<{
        symbol?: string;
        lastPrice?: string;
        priceChangePercent?: string;
      }>;

      const bySymbol = new Map<string, {price: number; change24h: number}>();
      if (Array.isArray(raw)) {
        for (const row of raw) {
          if (!row.symbol) continue;
          const price = Number.parseFloat(row.lastPrice ?? '');
          const change24h = Number.parseFloat(row.priceChangePercent ?? '');
          if (Number.isFinite(price)) {
            bySymbol.set(row.symbol, {
              price,
              change24h: Number.isFinite(change24h) ? change24h : 0,
            });
          }
        }
      }

      if (bySymbol.size >= 3) {
        const tickers: MarketTickerPayloadItem[] = [
          BOSSX_ITEM,
          ...PAIR_ORDER.map((spec) => {
            const hit = bySymbol.get(spec.binanceSymbol);
            return {
              pair: spec.pair,
              base: spec.base,
              quote: 'USDT' as const,
              binanceSymbol: spec.binanceSymbol,
              price: hit ? hit.price : null,
              change24h: hit ? hit.change24h : null,
              source: 'binance' as const,
            };
          }),
        ];

        marketPricesCache = {
          updatedAtMs: fetchNow,
          provider: 'binance',
          tickers,
        };
        return marketPricesCache;
      }
    } catch {
      // Fallback to CoinGecko below
    }

    try {
      const ids = PAIR_ORDER.map((p) => p.cgId).join(',');
      const rawCg = (await fetchJsonWithTimeout(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`
      )) as Record<string, {usd?: number; usd_24h_change?: number}>;

      const tickers: MarketTickerPayloadItem[] = [
        BOSSX_ITEM,
        ...PAIR_ORDER.map((spec) => {
          const entry = rawCg?.[spec.cgId];
          const price = typeof entry?.usd === 'number' ? entry.usd : null;
          const change24h =
            typeof entry?.usd_24h_change === 'number' ? entry.usd_24h_change : null;
          return {
            pair: spec.pair,
            base: spec.base,
            quote: 'USDT' as const,
            binanceSymbol: spec.binanceSymbol,
            price,
            change24h,
            source: 'coingecko' as const,
          };
        }),
      ];

      marketPricesCache = {
        updatedAtMs: fetchNow,
        provider: 'coingecko',
        tickers,
      };
      return marketPricesCache;
    } catch {
      if (marketPricesCache) {
        return marketPricesCache;
      }
      return {
        updatedAtMs: fetchNow,
        provider: 'partial',
        tickers: [
          BOSSX_ITEM,
          ...PAIR_ORDER.map((spec) => ({
            pair: spec.pair,
            base: spec.base,
            quote: 'USDT' as const,
            binanceSymbol: spec.binanceSymbol,
            price: null,
            change24h: null,
            source: 'binance' as const,
          })),
        ],
      };
    }
  })().finally(() => {
    if (inFlightPricesPromise === work) {
      inFlightPricesPromise = null;
    }
  });

  inFlightPricesPromise = work;
  return work;
}

export async function fetchBinancePairDetail(
  symbolRaw: string,
  intervalRaw: string
): Promise<MarketPairDetailPayload> {
  const upper = symbolRaw.toUpperCase();
  const symbol = ALLOWED_SYMBOLS.has(upper) ? upper : 'BTCUSDT';
  const interval = ALLOWED_INTERVALS.has(intervalRaw) ? intervalRaw : '15m';
  const cacheKey = `${symbol}:${interval}`;
  const now = Date.now();
  const cached = marketDetailCache.get(cacheKey);
  if (cached && now - cached.updatedAtMs < MARKET_CACHE_TTL_MS) {
    return cached;
  }

  const existingInFlight = inFlightDetailPromises.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async (): Promise<MarketPairDetailPayload> => {
    const fetchNow = Date.now();
    try {
      const [tickerRaw, depthRaw, klinesRaw] = await Promise.all([
        fetchJsonWithTimeout(
          `https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`
        ) as Promise<{
          lastPrice?: string;
          priceChangePercent?: string;
          highPrice?: string;
          lowPrice?: string;
          volume?: string;
          quoteVolume?: string;
        }>,
        fetchJsonWithTimeout(
          `https://api.binance.com/api/v3/depth?symbol=${symbol}&limit=15`
        ) as Promise<{
          bids?: Array<[string, string]>;
          asks?: Array<[string, string]>;
        }>,
        fetchJsonWithTimeout(
          `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=220`
        ) as Promise<Array<[number, string, string, string, string, string]>>,
      ]);

      const parseLevels = (rows?: Array<[string, string]>): MarketOrderBookLevel[] =>
        Array.isArray(rows)
          ? rows
              .slice(0, 12)
              .map(([p, q]) => {
                const price = Number.parseFloat(p);
                const amount = Number.parseFloat(q);
                return {
                  price: Number.isFinite(price) ? price : 0,
                  amount: Number.isFinite(amount) ? amount : 0,
                  total:
                    Number.isFinite(price) && Number.isFinite(amount)
                      ? price * amount
                      : 0,
                };
              })
              .filter((item) => item.price > 0 && item.amount > 0)
          : [];

      const candles: MarketCandlePoint[] = Array.isArray(klinesRaw)
        ? klinesRaw
            .map((row) => ({
              timeMs: Number(row[0]),
              open: Number.parseFloat(row[1]),
              high: Number.parseFloat(row[2]),
              low: Number.parseFloat(row[3]),
              close: Number.parseFloat(row[4]),
              volume: Number.parseFloat(row[5]),
            }))
            .filter(
              (c) =>
                Number.isFinite(c.timeMs) &&
                Number.isFinite(c.open) &&
                Number.isFinite(c.close)
            )
        : [];

      const lastPrice = Number.parseFloat(tickerRaw?.lastPrice ?? '');
      const change24h = Number.parseFloat(tickerRaw?.priceChangePercent ?? '');
      const high24h = Number.parseFloat(tickerRaw?.highPrice ?? '');
      const low24h = Number.parseFloat(tickerRaw?.lowPrice ?? '');
      const volume24h = Number.parseFloat(tickerRaw?.volume ?? '');
      const quoteVolume24h = Number.parseFloat(tickerRaw?.quoteVolume ?? '');

      const payload: MarketPairDetailPayload = {
        symbol,
        updatedAtMs: fetchNow,
        provider: 'binance',
        lastPrice: Number.isFinite(lastPrice) ? lastPrice : null,
        change24h: Number.isFinite(change24h) ? change24h : null,
        high24h: Number.isFinite(high24h) ? high24h : null,
        low24h: Number.isFinite(low24h) ? low24h : null,
        volume24h: Number.isFinite(volume24h) ? volume24h : null,
        quoteVolume24h: Number.isFinite(quoteVolume24h) ? quoteVolume24h : null,
        bids: parseLevels(depthRaw?.bids),
        asks: parseLevels(depthRaw?.asks),
        candles,
      };

      marketDetailCache.set(cacheKey, payload);
      return payload;
    } catch {
      if (cached) {
        return cached;
      }

      const cgId = CG_ID_MAP[symbol] ?? 'bitcoin';
      const rawCg = (await fetchJsonWithTimeout(
        `https://api.coingecko.com/api/v3/coins/${cgId}/market_chart?vs_currency=usd&days=7`
      )) as {
        prices?: Array<[number, number]>;
        total_volumes?: Array<[number, number]>;
      };

      const prices = Array.isArray(rawCg?.prices) ? rawCg.prices.slice(-120) : [];
      const volumes = Array.isArray(rawCg?.total_volumes)
        ? rawCg.total_volumes.slice(-120)
        : [];
      const candles: MarketCandlePoint[] = prices.map((point, idx) => {
        const prevClose = idx > 0 ? prices[idx - 1][1] : point[1];
        const close = point[1];
        return {
          timeMs: point[0],
          open: prevClose,
          high: Math.max(prevClose, close),
          low: Math.min(prevClose, close),
          close,
          volume: volumes[idx]?.[1] ?? 0,
        };
      });

      const firstPrice = candles[0]?.open ?? null;
      const lastPrice = candles[candles.length - 1]?.close ?? null;
      const high24h =
        candles.length > 0 ? Math.max(...candles.map((c) => c.high)) : null;
      const low24h =
        candles.length > 0 ? Math.min(...candles.map((c) => c.low)) : null;
      const change24h =
        firstPrice && lastPrice
          ? ((lastPrice - firstPrice) / firstPrice) * 100
          : null;

      const payload: MarketPairDetailPayload = {
        symbol,
        updatedAtMs: fetchNow,
        provider: 'coingecko',
        lastPrice,
        change24h,
        high24h,
        low24h,
        volume24h: null,
        quoteVolume24h: null,
        bids: [],
        asks: [],
        candles,
      };

      marketDetailCache.set(cacheKey, payload);
      return payload;
    }
  })().finally(() => {
    inFlightDetailPromises.delete(cacheKey);
  });

  inFlightDetailPromises.set(cacheKey, promise);
  return promise;
}
