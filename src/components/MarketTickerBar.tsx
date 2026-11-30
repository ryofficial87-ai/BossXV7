import {Activity, Minus, TrendingDown, TrendingUp} from 'lucide-react';
import {memo, useEffect, useRef, useState} from 'react';
import type {
  MarketBaseAsset,
  MarketPricesResponse,
  MarketTickerItem,
} from '../types/masternode';
import {CryptoAssetLogo} from './CryptoAssetLogo';

const INITIAL_TICKERS: MarketTickerItem[] = [
  {
    pair: 'BOSSX/USDT',
    base: 'BOSSX',
    quote: 'USDT',
    binanceSymbol: null,
    price: null,
    change24h: null,
    source: 'internal',
    note: 'Internal Token (Pre-Listing)',
  },
  {
    pair: 'BTC/USDT',
    base: 'BTC',
    quote: 'USDT',
    binanceSymbol: 'BTCUSDT',
    price: null,
    change24h: null,
    source: 'binance',
  },
  {
    pair: 'TRX/USDT',
    base: 'TRX',
    quote: 'USDT',
    binanceSymbol: 'TRXUSDT',
    price: null,
    change24h: null,
    source: 'binance',
  },
  {
    pair: 'SOL/USDT',
    base: 'SOL',
    quote: 'USDT',
    binanceSymbol: 'SOLUSDT',
    price: null,
    change24h: null,
    source: 'binance',
  },
  {
    pair: 'BNB/USDT',
    base: 'BNB',
    quote: 'USDT',
    binanceSymbol: 'BNBUSDT',
    price: null,
    change24h: null,
    source: 'binance',
  },
  {
    pair: 'ETH/USDT',
    base: 'ETH',
    quote: 'USDT',
    binanceSymbol: 'ETHUSDT',
    price: null,
    change24h: null,
    source: 'binance',
  },
];

function formatTickerPrice(base: MarketBaseAsset, price: number | null): string {
  if (price === null || !Number.isFinite(price)) {
    return base === 'BOSSX' ? 'Internal' : 'Memuat...';
  }
  if (base === 'TRX') {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    })}`;
  }
  if (price < 1) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    })}`;
  }
  return `$${price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const MarketTickerBar = memo(function MarketTickerBar() {
  const [tickers, setTickers] = useState<MarketTickerItem[]>(INITIAL_TICKERS);
  const [providerLabel, setProviderLabel] = useState<'Binance Live' | 'Market API'>('Market API');
  const wsConnectedRef = useRef(false);

  useEffect(() => {
    let active = true;
    let restController: AbortController | null = null;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;

    const loadFromRest = async () => {
      restController?.abort();
      const controller = new AbortController();
      restController = controller;
      try {
        const res = await fetch('/api/market/prices', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as MarketPricesResponse;
        if (!active || controller.signal.aborted || !Array.isArray(data.tickers)) return;
        setTickers(data.tickers);
        if (!wsConnectedRef.current) {
          setProviderLabel(data.provider === 'binance' ? 'Binance Live' : 'Market API');
        }
      } catch {
        // Keep last known values if transient fetch error occurs or aborted
      }
    };

    void loadFromRest();

    const connectWs = () => {
      if (!active) return;
      try {
        const streamUrl =
          'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/trxusdt@ticker/solusdt@ticker/bnbusdt@ticker/ethusdt@ticker';
        ws = new WebSocket(streamUrl);

        ws.onopen = () => {
          if (!active) return;
          reconnectAttempt = 0;
          wsConnectedRef.current = true;
          setProviderLabel('Binance Live');
        };

        ws.onmessage = (event) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(String(event.data)) as {
              data?: {
                s?: string;
                c?: string;
                P?: string;
              };
            };
            const symbol = parsed.data?.s;
            const nextPrice = Number.parseFloat(parsed.data?.c ?? '');
            const nextChange = Number.parseFloat(parsed.data?.P ?? '');
            if (!symbol || !Number.isFinite(nextPrice)) return;

            setTickers((prev) =>
              prev.map((item) =>
                item.binanceSymbol === symbol
                  ? {
                      ...item,
                      price: nextPrice,
                      change24h: Number.isFinite(nextChange)
                        ? nextChange
                        : item.change24h,
                      source: 'binance',
                    }
                  : item
              )
            );
          } catch {
            // Ignore malformed frame
          }
        };

        ws.onerror = () => {
          if (!active) return;
          wsConnectedRef.current = false;
        };

        ws.onclose = () => {
          if (!active) return;
          wsConnectedRef.current = false;
          const backoffMs = Math.min(30_000, 3_000 * Math.pow(2, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(connectWs, backoffMs);
        };
      } catch {
        wsConnectedRef.current = false;
      }
    };

    connectWs();

    const pollInterval = window.setInterval(() => {
      if (!wsConnectedRef.current) {
        void loadFromRest();
      }
    }, 5000);

    return () => {
      active = false;
      restController?.abort();
      window.clearInterval(pollInterval);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, []);

  return (
    <section
      aria-label="Update Harga Pasar Real-Time"
      className="bossx-surface overflow-hidden rounded-2xl"
    >
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-2.5 dark:border-white/[0.07] sm:px-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Activity
            aria-hidden="true"
            className="h-3.5 w-3.5 text-cyan-700 dark:text-[#22D3EE]"
          />
          <span className="font-display tracking-tight">Live Market Spot</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="font-normal text-slate-500 dark:text-slate-400">
            {providerLabel}
          </span>
        </div>
      </div>

      {/* 6 Pairs Grid with Hairline Dividers */}
      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200/75 sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0 dark:divide-white/[0.06]">
        {tickers.map((item) => {
          const hasChange =
            typeof item.change24h === 'number' && Number.isFinite(item.change24h);
          const isPositive = hasChange && (item.change24h ?? 0) > 0;
          const isNegative = hasChange && (item.change24h ?? 0) < 0;

          return (
            <div
              key={item.pair}
              className="flex flex-col justify-between gap-2 px-3 py-3 transition-colors hover:bg-slate-50/75 dark:hover:bg-white/[0.025] sm:gap-2.5 sm:px-4 sm:py-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                  <CryptoAssetLogo asset={item.base} className="h-6 w-6 sm:h-7 sm:w-7" />
                  <span className="truncate font-display text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100">
                    {item.pair}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-sm whitespace-nowrap">
                  {formatTickerPrice(item.base, item.price)}
                </span>

                {item.base === 'BOSSX' && item.price === null ? (
                  <span className="font-mono text-[10.5px] font-semibold text-[#9A7426] dark:text-[#E8C76A] whitespace-nowrap">
                    Pre-Listing
                  </span>
                ) : hasChange ? (
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                      isPositive
                        ? 'text-emerald-600 dark:text-[#22C55E]'
                        : isNegative
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isPositive ? (
                      <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : isNegative ? (
                      <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isPositive ? '+' : ''}
                      {(item.change24h ?? 0).toFixed(2)}%
                    </span>
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    --
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
