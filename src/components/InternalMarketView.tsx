import {
  ArrowDownUp,
  CandlestickChart,
  CheckCircle2,
  Coins,
  History,
  Info,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  InternalMarketPair,
  MarketCandlePoint,
  MarketChartTimeframe,
  MarketOrderBookLevel,
  MarketOrderRecord,
  MarketOrderSide,
  MarketOrderType,
  MarketPairDetailResponse,
} from '../types/masternode';
import {BinanceProChart} from './BinanceProChart';
import {BossXLogoMark} from './BossXLogo';
import {TradingViewBinanceWidget} from './TradingViewBinanceWidget';

interface InternalMarketViewProps {
  bossxBalance: number;
  usdtBalance: number;
  btcBalance: number;
  marketHistory: MarketOrderRecord[];
  onExecuteTrade: (params: {
    pair: InternalMarketPair;
    side: MarketOrderSide;
    orderType: MarketOrderType;
    price: number;
    amount: number;
  }) => {ok: boolean; message: string; order?: MarketOrderRecord};
  onGoToDeposit: () => void;
}

const MARKET_FEE_RATE = 0.001; // 0.1%
const DEFAULT_BOSSX_REFERENCE_PRICE = 1.0;

function timeframeStepMs(tf: MarketChartTimeframe): number {
  switch (tf) {
    case '1m':
      return 60_000;
    case '3m':
      return 3 * 60_000;
    case '5m':
      return 5 * 60_000;
    case '15m':
      return 15 * 60_000;
    case '30m':
      return 30 * 60_000;
    case '1h':
      return 3_600_000;
    case '2h':
      return 2 * 3_600_000;
    case '4h':
      return 4 * 3_600_000;
    case '6h':
      return 6 * 3_600_000;
    case '12h':
      return 12 * 3_600_000;
    case '1d':
      return 86_400_000;
    case '3d':
      return 3 * 86_400_000;
    case '1w':
      return 7 * 86_400_000;
  }
}

function buildInternalBossxCandles(
  tf: MarketChartTimeframe
): MarketCandlePoint[] {
  const stepMs = timeframeStepMs(tf);
  const now = Math.floor(Date.now() / stepMs) * stepMs;
  const totalBars = 140;
  const fixedPrice = DEFAULT_BOSSX_REFERENCE_PRICE;
  const baseCandles: MarketCandlePoint[] = [];

  for (let i = 0; i < totalBars; i += 1) {
    const timeMs = now - (totalBars - 1 - i) * stepMs;
    baseCandles.push({
      timeMs,
      open: fixedPrice,
      high: fixedPrice,
      low: fixedPrice,
      close: fixedPrice,
      volume: 1500 + ((i * 137) % 1200),
    });
  }

  return baseCandles;
}

function buildInternalBossxOrderBook(): {
  asks: MarketOrderBookLevel[];
  bids: MarketOrderBookLevel[];
} {
  const fixedPrice = DEFAULT_BOSSX_REFERENCE_PRICE;
  const sizes = [380, 740, 1120, 1650, 2180, 2850, 3400, 4100, 5200, 6400];

  const asks: MarketOrderBookLevel[] = sizes.map((amount) => ({
    price: fixedPrice,
    amount,
    total: Number((fixedPrice * amount).toFixed(2)),
  }));

  const bids: MarketOrderBookLevel[] = sizes.map((amount) => ({
    price: fixedPrice,
    amount: amount + 95,
    total: Number((fixedPrice * (amount + 95)).toFixed(2)),
  }));

  return {asks, bids};
}

function formatPriceByPair(pair: InternalMarketPair, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Memuat...';
  if (pair === 'BOSSX/USDT') {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    });
  }
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatBtcAmount(value: number): string {
  if (!Number.isFinite(value)) return '0.0000000';
  const fixed8 = value.toFixed(8);
  return fixed8.endsWith('0') ? value.toFixed(7) : fixed8;
}

export function InternalMarketView({
  bossxBalance,
  usdtBalance,
  btcBalance,
  marketHistory,
  onExecuteTrade,
  onGoToDeposit,
}: InternalMarketViewProps) {
  const [selectedPair, setSelectedPair] =
    useState<InternalMarketPair>('BTC/USDT');
  const [timeframe, setTimeframe] = useState<MarketChartTimeframe>('15m');
  const [btcChartMode, setBtcChartMode] = useState<'tradingview' | 'local'>(
    'tradingview'
  );

  const [btcDetail, setBtcDetail] = useState<MarketPairDetailResponse | null>(
    null
  );
  const [isLoadingBtc, setIsLoadingBtc] = useState(false);
  const [btcError, setBtcError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const [side, setSide] = useState<MarketOrderSide>('sell');
  const [orderType, setOrderType] = useState<MarketOrderType>('market');
  const [limitPriceInput, setLimitPriceInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [historyPairFilter, setHistoryPairFilter] = useState<
    'ALL' | InternalMarketPair
  >('ALL');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const btcAbortRef = useRef<AbortController | null>(null);
  const btcRequestSeqRef = useRef(0);

  const fetchBtcDetail = useCallback(async (tf: MarketChartTimeframe) => {
    btcAbortRef.current?.abort();
    const controller = new AbortController();
    btcAbortRef.current = controller;
    const seq = ++btcRequestSeqRef.current;

    setIsLoadingBtc(true);
    setBtcError(null);
    try {
      const res = await fetch(
        `/api/market/detail?symbol=BTCUSDT&interval=${encodeURIComponent(tf)}`,
        {cache: 'no-store', signal: controller.signal}
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as MarketPairDetailResponse;
      if (controller.signal.aborted || seq !== btcRequestSeqRef.current) return;
      setBtcDetail(data);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (seq === btcRequestSeqRef.current) {
        setBtcError('Feed Binance REST sedang sibuk, mencoba sinkronisasi ulang...');
      }
    } finally {
      if (seq === btcRequestSeqRef.current) {
        setIsLoadingBtc(false);
      }
    }
  }, []);

  useEffect(() => {
    if (selectedPair !== 'BTC/USDT') return;
    void fetchBtcDetail(timeframe);
    const interval = window.setInterval(() => {
      void fetchBtcDetail(timeframe);
    }, 12000);
    return () => {
      window.clearInterval(interval);
      btcAbortRef.current?.abort();
    };
  }, [fetchBtcDetail, selectedPair, timeframe]);

  useEffect(() => {
    if (selectedPair !== 'BTC/USDT') {
      setWsConnected(false);
      return;
    }
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;

    const connectWs = () => {
      if (!active) return;
      try {
        ws = new WebSocket(
          `wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/btcusdt@depth10@1000ms/btcusdt@kline_${timeframe}`
        );

        ws.onopen = () => {
          if (!active) return;
          reconnectAttempt = 0;
          setWsConnected(true);
        };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            stream?: string;
            data?: {
              c?: string;
              P?: string;
              h?: string;
              l?: string;
              v?: string;
              q?: string;
              bids?: Array<[string, string]>;
              asks?: Array<[string, string]>;
              k?: {
                t?: number;
                i?: string;
                o?: string;
                h?: string;
                l?: string;
                c?: string;
                v?: string;
              };
            };
          };

          if (msg.stream === 'btcusdt@ticker' && msg.data?.c) {
            const nextPrice = Number.parseFloat(msg.data.c);
            const nextChange = Number.parseFloat(msg.data.P ?? '');
            const nextHigh = Number.parseFloat(msg.data.h ?? '');
            const nextLow = Number.parseFloat(msg.data.l ?? '');
            const nextVol = Number.parseFloat(msg.data.v ?? '');
            const nextQuoteVol = Number.parseFloat(msg.data.q ?? '');

            if (!Number.isFinite(nextPrice)) return;
            setBtcDetail((prev) => {
              if (!prev) return prev;
              const updatedCandles =
                prev.candles.length > 0
                  ? prev.candles.map((c, idx) =>
                      idx === prev.candles.length - 1
                        ? {
                            ...c,
                            close: nextPrice,
                            high: Math.max(c.high, nextPrice),
                            low: Math.min(c.low, nextPrice),
                          }
                        : c
                    )
                  : prev.candles;

              return {
                ...prev,
                provider: 'binance',
                updatedAtMs: Date.now(),
                lastPrice: nextPrice,
                change24h: Number.isFinite(nextChange)
                  ? nextChange
                  : prev.change24h,
                high24h: Number.isFinite(nextHigh) ? nextHigh : prev.high24h,
                low24h: Number.isFinite(nextLow) ? nextLow : prev.low24h,
                volume24h: Number.isFinite(nextVol) ? nextVol : prev.volume24h,
                quoteVolume24h: Number.isFinite(nextQuoteVol)
                  ? nextQuoteVol
                  : prev.quoteVolume24h,
                candles: updatedCandles,
              };
            });
          } else if (msg.stream?.startsWith('btcusdt@kline_') && msg.data?.k) {
            const k = msg.data.k;
            const kTime = Number(k.t);
            const kOpen = Number.parseFloat(k.o ?? '');
            const kHigh = Number.parseFloat(k.h ?? '');
            const kLow = Number.parseFloat(k.l ?? '');
            const kClose = Number.parseFloat(k.c ?? '');
            const kVol = Number.parseFloat(k.v ?? '');
            if (
              !Number.isFinite(kTime) ||
              !Number.isFinite(kOpen) ||
              !Number.isFinite(kClose)
            ) {
              return;
            }
            const nextBar: MarketCandlePoint = {
              timeMs: kTime,
              open: kOpen,
              high: Number.isFinite(kHigh) ? kHigh : Math.max(kOpen, kClose),
              low: Number.isFinite(kLow) ? kLow : Math.min(kOpen, kClose),
              close: kClose,
              volume: Number.isFinite(kVol) ? kVol : 0,
            };

            setBtcDetail((prev) => {
              if (!prev) return prev;
              if (prev.candles.length === 0) {
                return {...prev, candles: [nextBar], lastPrice: kClose};
              }
              const last = prev.candles[prev.candles.length - 1];
              let nextCandles: MarketCandlePoint[];
              if (last.timeMs === kTime) {
                nextCandles = [
                  ...prev.candles.slice(0, -1),
                  nextBar,
                ];
              } else if (kTime > last.timeMs) {
                nextCandles = [...prev.candles, nextBar].slice(-220);
              } else {
                nextCandles = prev.candles;
              }
              return {
                ...prev,
                provider: 'binance',
                updatedAtMs: Date.now(),
                lastPrice: kClose,
                candles: nextCandles,
              };
            });
          } else if (
            msg.stream === 'btcusdt@depth10@1000ms' &&
            msg.data?.bids &&
            msg.data?.asks
          ) {
            const parseLevels = (rows: Array<[string, string]>) =>
              rows
                .slice(0, 12)
                .map(([p, q]) => {
                  const price = Number.parseFloat(p);
                  const amount = Number.parseFloat(q);
                  return {
                    price,
                    amount,
                    total: price * amount,
                  };
                })
                .filter((r) => Number.isFinite(r.price) && r.price > 0 && r.amount > 0);

            const nextBids = parseLevels(msg.data.bids);
            const nextAsks = parseLevels(msg.data.asks);
            setBtcDetail((prev) =>
              prev
                ? {
                    ...prev,
                    bids: nextBids.length > 0 ? nextBids : prev.bids,
                    asks: nextAsks.length > 0 ? nextAsks : prev.asks,
                  }
                : prev
            );
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

        ws.onclose = () => {
          if (!active) return;
          setWsConnected(false);
          const backoffMs = Math.min(30_000, 3_000 * Math.pow(2, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(connectWs, backoffMs);
        };
        ws.onerror = () => {
          if (active) setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    };

    connectWs();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [selectedPair, timeframe]);

  const latestBossxTradePrice = DEFAULT_BOSSX_REFERENCE_PRICE;

  const bossxCandles = useMemo(
    () => buildInternalBossxCandles(timeframe),
    [timeframe]
  );

  const bossxOrderBook = useMemo(() => buildInternalBossxOrderBook(), []);

  const activeCandles =
    selectedPair === 'BOSSX/USDT' ? bossxCandles : btcDetail?.candles ?? [];
  const activeAsks =
    selectedPair === 'BOSSX/USDT'
      ? bossxOrderBook.asks
      : btcDetail?.asks ?? [];
  const activeBids =
    selectedPair === 'BOSSX/USDT'
      ? bossxOrderBook.bids
      : btcDetail?.bids ?? [];

  const activeReferencePrice = useMemo(() => {
    if (selectedPair === 'BOSSX/USDT') return DEFAULT_BOSSX_REFERENCE_PRICE;
    return btcDetail?.lastPrice ?? null;
  }, [btcDetail?.lastPrice, selectedPair]);

  const active24hChange =
    selectedPair === 'BOSSX/USDT' ? 0 : btcDetail?.change24h ?? null;

  const activeHigh24h =
    selectedPair === 'BOSSX/USDT'
      ? DEFAULT_BOSSX_REFERENCE_PRICE
      : btcDetail?.high24h ?? null;

  const activeLow24h =
    selectedPair === 'BOSSX/USDT'
      ? DEFAULT_BOSSX_REFERENCE_PRICE
      : btcDetail?.low24h ?? null;

  const handleSelectPair = (pair: InternalMarketPair) => {
    setSelectedPair(pair);
    setFeedback(null);
    setAmountInput('');
    if (pair === 'BOSSX/USDT') {
      setLimitPriceInput(DEFAULT_BOSSX_REFERENCE_PRICE.toFixed(4));
    } else if (btcDetail?.lastPrice) {
      setLimitPriceInput(btcDetail.lastPrice.toFixed(2));
    } else {
      setLimitPriceInput('');
    }
  };

  const handleOrderBookPriceClick = (price: number) => {
    setOrderType('limit');
    setLimitPriceInput(
      selectedPair === 'BOSSX/USDT'
        ? DEFAULT_BOSSX_REFERENCE_PRICE.toFixed(4)
        : price.toFixed(2)
    );
    setFeedback(null);
  };

  const baseSymbol = selectedPair === 'BOSSX/USDT' ? 'BOSSX' : 'BTC';
  const availableBaseBalance =
    selectedPair === 'BOSSX/USDT' ? bossxBalance : btcBalance;

  const executionPrice = useMemo(() => {
    if (selectedPair === 'BOSSX/USDT') {
      return DEFAULT_BOSSX_REFERENCE_PRICE;
    }
    if (orderType === 'limit') {
      const parsed = Number.parseFloat(limitPriceInput);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return activeReferencePrice ?? 0;
  }, [activeReferencePrice, limitPriceInput, orderType, selectedPair]);

  const parsedAmount = Number.parseFloat(amountInput);
  const effectiveAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const subtotalUsdt = effectiveAmount * executionPrice;
  const feeAmount =
    side === 'buy'
      ? effectiveAmount * MARKET_FEE_RATE
      : subtotalUsdt * MARKET_FEE_RATE;
  const estimatedReceive =
    side === 'buy'
      ? Math.max(0, effectiveAmount - feeAmount)
      : Math.max(0, subtotalUsdt - feeAmount);

  const handlePercentFill = (pct: number) => {
    setFeedback(null);
    if (side === 'buy') {
      if (executionPrice <= 0) return;
      const usdtBudget = usdtBalance * (pct / 100);
      const rawBase = usdtBudget / executionPrice;
      const decimals = selectedPair === 'BOSSX/USDT' ? 4 : 7;
      const floored =
        Math.floor(rawBase * Math.pow(10, decimals)) / Math.pow(10, decimals);
      setAmountInput(floored > 0 ? String(floored) : '0');
    } else {
      const rawBase = availableBaseBalance * (pct / 100);
      const decimals = selectedPair === 'BOSSX/USDT' ? 4 : 7;
      const floored =
        Math.floor(rawBase * Math.pow(10, decimals)) / Math.pow(10, decimals);
      setAmountInput(floored > 0 ? String(floored) : '0');
    }
  };

  const handleSubmitOrder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (executionPrice <= 0) {
      setFeedback({
        type: 'error',
        text:
          orderType === 'limit'
            ? 'Masukkan harga limit yang valid lebih besar dari 0.'
            : 'Harga pasar live belum tersedia. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFeedback({
        type: 'error',
        text: `Masukkan nominal ${baseSymbol} yang ingin di-${side === 'buy' ? 'beli' : 'jual'}.`,
      });
      return;
    }

    const result = onExecuteTrade({
      pair: selectedPair,
      side,
      orderType,
      price: executionPrice,
      amount: parsedAmount,
    });

    if (result.ok) {
      setFeedback({type: 'success', text: result.message});
      setAmountInput('');
    } else {
      setFeedback({type: 'error', text: result.message});
    }
  };

  const filteredHistory = useMemo(() => {
    const sorted = [...marketHistory].sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    if (historyPairFilter === 'ALL') return sorted;
    return sorted.filter((item) => item.pair === historyPairFilter);
  }, [historyPairFilter, marketHistory]);

  const maxAskTotal = useMemo(
    () => Math.max(1, ...activeAsks.map((a) => a.total)),
    [activeAsks]
  );
  const maxBidTotal = useMemo(
    () => Math.max(1, ...activeBids.map((b) => b.total)),
    [activeBids]
  );

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Header & Pair Selector */}
      <section
        aria-label="Header Internal Market"
        className="bossx-surface-gold flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <CandlestickChart
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8F9FB] sm:text-xl">
              Internal Market Spot
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Jual beli BOSSX / USDT internal dan pantau pasar BTC / USDT live langsung dari Binance
          </p>
        </div>

        {/* Pair Switcher */}
        <div className="bossx-well grid w-full grid-cols-2 items-center gap-1.5 rounded-xl p-1 sm:flex sm:w-auto">
          <button
            type="button"
            onClick={() => handleSelectPair('BOSSX/USDT')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
              selectedPair === 'BOSSX/USDT'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#192642] dark:text-[#E8C76A]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <BossXLogoMark className="h-4 w-4" roundedClassName="rounded-full" />
            <span>BOSSX/USDT</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectPair('BTC/USDT')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
              selectedPair === 'BTC/USDT'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#192642] dark:text-[#22D3EE]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <span className="font-mono text-amber-500">₿</span>
            <span>BTC/USDT</span>
            <span className="hidden font-mono text-[10px] font-medium text-cyan-700 dark:text-[#22D3EE] sm:inline">
              Binance
            </span>
          </button>
        </div>
      </section>

      {/* Wallet Balances Strip */}
      <section
        aria-label="Saldo Dompet Trading Internal"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        <div className="bossx-surface flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Saldo BOSSX
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate">
              {bossxBalance.toFixed(8)}
            </p>
          </div>
          <BossXLogoMark className="h-9 w-9 shrink-0" roundedClassName="rounded-full" />
        </div>

        <div className="bossx-surface flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Saldo USDT
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-[#22C55E] tabular-nums truncate">
              ${usdtBalance.toFixed(2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                USDT
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToDeposit}
            className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] whitespace-nowrap"
          >
            + Deposit
          </button>
        </div>

        <div className="bossx-surface flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Saldo BTC Spot
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums truncate">
              {formatBtcAmount(btcBalance)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                BTC
              </span>
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/35 bg-amber-500/10 font-mono text-sm font-bold text-amber-600 dark:text-amber-400">
            ₿
          </span>
        </div>
      </section>

      {/* Market Stats Strip for Active Pair */}
      <section
        aria-label="Statistik Pasar Aktif"
        className="bossx-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl px-4 py-4 sm:px-5"
      >
        <div className="grid w-full grid-cols-2 items-center gap-4 sm:flex sm:w-auto sm:flex-wrap sm:gap-6">
          <div className="col-span-2 sm:col-span-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                {selectedPair}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {selectedPair === 'BOSSX/USDT'
                  ? 'Internal Spot Desk'
                  : wsConnected
                    ? 'Binance Live (WebSocket)'
                    : btcDetail?.provider === 'coingecko'
                      ? 'Market Feed Fallback'
                      : 'Binance Spot API'}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-2xl">
              ${formatPriceByPair(selectedPair, activeReferencePrice)}
            </p>
          </div>

          <div className="h-8 w-px bg-slate-200 dark:bg-white/[0.08] hidden sm:block" />

          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Perubahan 24J
            </p>
            {active24hChange !== null ? (
              <p
                className={`mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums ${
                  active24hChange >= 0
                    ? 'text-emerald-600 dark:text-[#22C55E]'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {active24hChange >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                <span>
                  {active24hChange >= 0 ? '+' : ''}
                  {active24hChange.toFixed(2)}%
                </span>
              </p>
            ) : (
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-400">
                --
              </p>
            )}
          </div>

          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tertinggi 24J
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              ${formatPriceByPair(selectedPair, activeHigh24h)}
            </p>
          </div>

          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Terendah 24J
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              ${formatPriceByPair(selectedPair, activeLow24h)}
            </p>
          </div>

          {selectedPair === 'BTC/USDT' && btcDetail?.quoteVolume24h && (
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Volume 24J (USDT)
              </p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                $
                {(btcDetail.quoteVolume24h / 1_000_000).toLocaleString('en-US', {
                  maximumFractionDigits: 1,
                })}
                M
              </p>
            </div>
          )}
        </div>

        {selectedPair === 'BTC/USDT' && (
          <button
            type="button"
            onClick={() => void fetchBtcDetail(timeframe)}
            disabled={isLoadingBtc}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoadingBtc ? 'animate-spin' : ''}`}
            />
            <span>Refresh Binance</span>
          </button>
        )}
      </section>

      {selectedPair === 'BTC/USDT' && btcError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300"
        >
          <Info className="h-4 w-4 shrink-0" />
          <span>{btcError}</span>
        </div>
      )}

      {/* Top Workspace: TradingView / Binance Pro Chart (8 cols) + Order Book (4 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-stretch">
        <section
          aria-label="Grafik Trading Profesional"
          className="xl:col-span-8 flex flex-col gap-2"
        >
          {selectedPair === 'BTC/USDT' && btcChartMode === 'tradingview' ? (
            <TradingViewBinanceWidget
              symbol="BINANCE:BTCUSDT"
              timeframe={timeframe}
              onFallbackToLocalChart={() => setBtcChartMode('local')}
            />
          ) : (
            <>
              {selectedPair === 'BTC/USDT' && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs dark:border-[#1E293B] dark:bg-[#0B0E11]">
                  <span className="text-slate-500 dark:text-[#848E9C]">
                    Menampilkan Chart Binance Lokal
                  </span>
                  <button
                    type="button"
                    onClick={() => setBtcChartMode('tradingview')}
                    className="rounded-md bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-500/25 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]"
                  >
                    Buka TradingView Asli
                  </button>
                </div>
              )}
              <BinanceProChart
                pair={selectedPair}
                candles={activeCandles}
                timeframe={timeframe}
                onChangeTimeframe={setTimeframe}
                livePrice={activeReferencePrice}
                isLoading={selectedPair === 'BTC/USDT' && isLoadingBtc}
                wsConnected={selectedPair === 'BTC/USDT' && wsConnected}
                onSelectPriceForLimit={handleOrderBookPriceClick}
              />
            </>
          )}
        </section>

        {/* Order Book (4 cols) */}
        <section
          aria-label="Order Book"
          className="bossx-surface xl:col-span-4 flex flex-col justify-between rounded-2xl p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Order Book
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-[#848E9C]">
                Klik harga untuk Limit
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 text-[11px] font-semibold text-slate-400 dark:text-[#848E9C]">
              <span>Harga (USDT)</span>
              <span className="text-right">Jumlah ({baseSymbol})</span>
              <span className="text-right">Total</span>
            </div>

            {/* Asks (Sell Orders - Red) */}
            <div className="mt-2 space-y-1">
              {[...activeAsks]
                .slice(0, 9)
                .reverse()
                .map((level, idx) => {
                  const widthPct = Math.min(100, (level.total / maxAskTotal) * 100);
                  return (
                    <button
                      key={`ask-${idx}-${level.price}`}
                      type="button"
                      onClick={() => handleOrderBookPriceClick(level.price)}
                      className="relative grid w-full grid-cols-3 items-center rounded px-1.5 py-1 text-left font-mono text-[11px] tabular-nums hover:bg-rose-500/10 transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-0 rounded bg-rose-500/12"
                        style={{width: `${widthPct}%`}}
                      />
                      <span className="relative z-10 font-semibold text-rose-600 dark:text-[#F6465D]">
                        {formatPriceByPair(selectedPair, level.price)}
                      </span>
                      <span className="relative z-10 text-right text-slate-700 dark:text-slate-300">
                        {selectedPair === 'BOSSX/USDT'
                          ? level.amount.toFixed(0)
                          : level.amount.toFixed(4)}
                      </span>
                      <span className="relative z-10 text-right text-slate-500 dark:text-[#848E9C]">
                        {level.total.toFixed(0)}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Mid Spread Price */}
          <div className="bossx-well my-3 flex items-center justify-between rounded-lg px-3 py-2.5">
            <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              ${formatPriceByPair(selectedPair, activeReferencePrice)}
            </span>
            <span className="font-mono text-[10.5px] text-slate-500 dark:text-[#848E9C]">
              {selectedPair === 'BOSSX/USDT'
                ? 'Fixed Price $1.0000'
                : 'Binance Spot Book'}
            </span>
          </div>

          {/* Bids (Buy Orders - Green) */}
          <div className="space-y-1">
            {activeBids.slice(0, 9).map((level, idx) => {
              const widthPct = Math.min(100, (level.total / maxBidTotal) * 100);
              return (
                <button
                  key={`bid-${idx}-${level.price}`}
                  type="button"
                  onClick={() => handleOrderBookPriceClick(level.price)}
                  className="relative grid w-full grid-cols-3 items-center rounded px-1.5 py-1 text-left font-mono text-[11px] tabular-nums hover:bg-emerald-500/10 transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 rounded bg-emerald-500/12"
                    style={{width: `${widthPct}%`}}
                  />
                  <span className="relative z-10 font-semibold text-emerald-600 dark:text-[#0ECB81]">
                    {formatPriceByPair(selectedPair, level.price)}
                  </span>
                  <span className="relative z-10 text-right text-slate-700 dark:text-slate-300">
                    {selectedPair === 'BOSSX/USDT'
                      ? level.amount.toFixed(0)
                      : level.amount.toFixed(4)}
                  </span>
                  <span className="relative z-10 text-right text-slate-500 dark:text-[#848E9C]">
                    {level.total.toFixed(0)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Workspace: Spot Buy/Sell Form (5 cols) + Trade History (7 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        <section
          aria-label="Form Jual Beli Internal Market"
          className="bossx-surface xl:col-span-5 rounded-2xl p-5"
        >
          {/* Buy / Sell Segmented Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#0E1729]">
            <button
              type="button"
              onClick={() => {
                setSide('buy');
                setFeedback(null);
              }}
              className={`h-10 rounded-lg text-xs font-bold transition-colors ${
                side === 'buy'
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-[#16A34A]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Beli {baseSymbol}
            </button>
            <button
              type="button"
              onClick={() => {
                setSide('sell');
                setFeedback(null);
              }}
              className={`h-10 rounded-lg text-xs font-bold transition-colors ${
                side === 'sell'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Jual {baseSymbol}
            </button>
          </div>

          {/* Order Type Switch */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <button
                type="button"
                onClick={() => setOrderType('market')}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${
                  orderType === 'market'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#192642] dark:text-[#E8C76A]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Market (Instan)
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderType('limit');
                  if (!limitPriceInput && activeReferencePrice) {
                    setLimitPriceInput(
                      selectedPair === 'BOSSX/USDT'
                        ? activeReferencePrice.toFixed(4)
                        : activeReferencePrice.toFixed(2)
                    );
                  }
                }}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${
                  orderType === 'limit'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#192642] dark:text-[#22D3EE]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Limit Order
              </button>
            </div>

            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {side === 'buy'
                ? `USDT: ${usdtBalance.toFixed(2)}`
                : `${baseSymbol}: ${
                    selectedPair === 'BOSSX/USDT'
                      ? bossxBalance.toFixed(4)
                      : formatBtcAmount(btcBalance)
                  }`}
            </span>
          </div>

          <form onSubmit={handleSubmitOrder} className="mt-4 space-y-4">
            {/* Price Input */}
            <div>
              <label
                htmlFor="market-price-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Harga ({selectedPair})
              </label>
              <div className="relative">
                <input
                  id="market-price-input"
                  type="number"
                  step="any"
                  disabled={
                    orderType === 'market' || selectedPair === 'BOSSX/USDT'
                  }
                  value={
                    selectedPair === 'BOSSX/USDT'
                      ? DEFAULT_BOSSX_REFERENCE_PRICE.toFixed(4)
                      : orderType === 'market'
                        ? activeReferencePrice !== null
                          ? activeReferencePrice.toFixed(2)
                          : ''
                        : limitPriceInput
                  }
                  onChange={(e) => {
                    setLimitPriceInput(e.target.value);
                    setFeedback(null);
                  }}
                  placeholder="Harga per 1 unit"
                  className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-16 pl-3.5 font-mono text-sm font-semibold text-slate-900 disabled:opacity-75 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                />
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                  USDT
                </span>
              </div>
            </div>

            {/* Amount Input */}
            <div>
              <label
                htmlFor="market-amount-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Jumlah ({baseSymbol})
              </label>
              <div className="relative">
                <input
                  id="market-amount-input"
                  type="number"
                  step="any"
                  min={0.000001}
                  required
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setFeedback(null);
                  }}
                  placeholder={`Masukkan jumlah ${baseSymbol}`}
                  className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-16 pl-3.5 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                />
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-mono text-xs font-bold text-[#9A7426] dark:text-[#E8C76A]">
                  {baseSymbol}
                </span>
              </div>

              {/* Percent Quick Buttons */}
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handlePercentFill(pct)}
                    className="h-8 rounded-lg border border-slate-200/85 bg-slate-50 font-mono text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-300 dark:hover:bg-[#192642] transition-colors"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Order Summary */}
            <div className="bossx-well rounded-xl p-3.5 text-xs">
              <div className="flex items-center justify-between py-0.5">
                <span className="text-slate-500 dark:text-slate-400">
                  Total Nilai Order
                </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {subtotalUsdt.toFixed(4)} USDT
                </span>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-slate-500 dark:text-slate-400">
                  Biaya Market (0.10%)
                </span>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {feeAmount.toFixed(6)} {side === 'buy' ? baseSymbol : 'USDT'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-white/[0.06]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Estimasi Diterima
                </span>
                <span className="font-mono text-sm font-bold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                  {estimatedReceive.toFixed(side === 'buy' ? 6 : 4)}{' '}
                  {side === 'buy' ? baseSymbol : 'USDT'}
                </span>
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/35 dark:text-rose-300'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold text-white transition-all whitespace-nowrap ${
                side === 'buy'
                  ? 'bg-emerald-600 hover:bg-emerald-700 dark:bg-[#16A34A] dark:hover:bg-[#15803D]'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <ArrowDownUp className="h-4 w-4" />
              <span>
                {side === 'buy' ? `Beli ${baseSymbol}` : `Jual ${baseSymbol}`} (
                {orderType === 'market' ? 'Market' : 'Limit'})
              </span>
            </button>
          </form>
        </section>

        {/* Trade History (7 cols) */}
        <section
          aria-label="Riwayat Transaksi Internal Market"
          className="bossx-surface xl:col-span-7 rounded-2xl p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Riwayat Transaksi Market
              </h3>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0E1729]">
              {(['ALL', 'BOSSX/USDT', 'BTC/USDT'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setHistoryPairFilter(tab)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    historyPairFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#192642] dark:text-[#E8C76A]'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab === 'ALL' ? 'Semua Pair' : tab}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-500">
                <Coins className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum Ada Order Internal Market
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Transaksi jual beli BOSSX/USDT atau BTC/USDT yang Anda eksekusi akan tercatat otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="mt-4">
              {/* Mobile Cards View */}
              <div className="space-y-2.5 md:hidden">
                {filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 text-xs dark:border-[#1F2D45] dark:bg-[#0E1729]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-bold ${
                            item.side === 'buy'
                              ? 'text-emerald-600 dark:text-[#22C55E]'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {item.side === 'buy' ? 'BELI' : 'JUAL'}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.pair}
                        </span>
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium capitalize text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                          {item.orderType}
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.createdAtText}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="block font-sans text-[10px] text-slate-500 dark:text-slate-400">
                          Harga
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          ${formatPriceByPair(item.pair, item.price)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block font-sans text-[10px] text-slate-500 dark:text-slate-400">
                          Jumlah
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.pair === 'BOSSX/USDT'
                            ? item.amount.toFixed(4)
                            : formatBtcAmount(item.amount)}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[10px] text-slate-500 dark:text-slate-400">
                          Total
                        </span>
                        <span className="font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                          ${item.totalUsdt.toFixed(4)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block font-sans text-[10px] text-slate-500 dark:text-slate-400">
                          Biaya
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {item.fee.toFixed(6)} {item.feeAsset}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 dark:border-white/[0.07] dark:text-slate-400">
                      <th className="py-2.5 pr-3">Waktu</th>
                      <th className="py-2.5 px-3">Pair</th>
                      <th className="py-2.5 px-3">Arah</th>
                      <th className="py-2.5 px-3">Tipe</th>
                      <th className="py-2.5 px-3 text-right">Harga</th>
                      <th className="py-2.5 px-3 text-right">Jumlah</th>
                      <th className="py-2.5 px-3 text-right">Total (USDT)</th>
                      <th className="py-2.5 pl-3 text-right">Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 font-mono tabular-nums dark:divide-white/[0.06]">
                    {filteredHistory.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3 pr-3 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {item.createdAtText}
                        </td>
                        <td className="py-3 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {item.pair}
                        </td>
                        <td
                          className={`py-3 px-3 font-sans font-bold whitespace-nowrap ${
                            item.side === 'buy'
                              ? 'text-emerald-600 dark:text-[#22C55E]'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {item.side === 'buy' ? 'BELI' : 'JUAL'}
                        </td>
                        <td className="py-3 px-3 font-sans text-slate-600 dark:text-slate-300 capitalize">
                          {item.orderType}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-800 dark:text-slate-200">
                          ${formatPriceByPair(item.pair, item.price)}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-900 dark:text-slate-100">
                          {item.pair === 'BOSSX/USDT'
                            ? item.amount.toFixed(4)
                            : formatBtcAmount(item.amount)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                          ${item.totalUsdt.toFixed(4)}
                        </td>
                        <td className="py-3 pl-3 text-right text-slate-500 dark:text-slate-400">
                          {item.fee.toFixed(6)} {item.feeAsset}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
