import {AlertCircle, Maximize2, Minimize2, RefreshCw} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {MarketChartTimeframe} from '../types/masternode';

interface TradingViewBinanceWidgetProps {
  symbol?: string;
  timeframe: MarketChartTimeframe;
  onFallbackToLocalChart?: () => void;
}

function mapTimeframeToTradingView(tf: MarketChartTimeframe): string {
  switch (tf) {
    case '1m':
      return '1';
    case '3m':
      return '3';
    case '5m':
      return '5';
    case '15m':
      return '15';
    case '30m':
      return '30';
    case '1h':
      return '60';
    case '2h':
      return '120';
    case '4h':
      return '240';
    case '6h':
      return '360';
    case '12h':
      return '720';
    case '1d':
      return 'D';
    case '3d':
      return '3D';
    case '1w':
      return 'W';
  }
}

export function TradingViewBinanceWidget({
  symbol = 'BINANCE:BTCUSDT',
  timeframe,
  onFallbackToLocalChart,
}: TradingViewBinanceWidgetProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true
  );
  const [isExpanded, setIsExpanded] = useState(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDarkTheme(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  const initialInterval = mapTimeframeToTradingView(timeframe);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    setLoadState('loading');
    container.innerHTML = '';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = '100%';
    widgetDiv.style.width = '100%';
    container.appendChild(widgetDiv);

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src =
      'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async = true;

    const config = {
      autosize: true,
      symbol,
      interval: initialInterval,
      timezone: 'Asia/Jakarta',
      theme: isDarkTheme ? 'dark' : 'light',
      style: '1',
      locale: 'en',
      allow_symbol_change: true,
      calendar: false,
      details: false,
      hotlist: false,
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      hide_legend: false,
      save_image: true,
      withdateranges: true,
      backgroundColor: isDarkTheme ? '#0B0E11' : '#FFFFFF',
      gridColor: isDarkTheme
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.06)',
      support_host: 'https://www.tradingview.com',
    };

    script.text = JSON.stringify(config);

    let settled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!settled) {
        const hasIframe = Boolean(container.querySelector('iframe'));
        setLoadState(hasIframe ? 'ready' : 'error');
      }
    }, 9000);

    script.onload = () => {
      settled = true;
      window.clearTimeout(fallbackTimer);
      setLoadState('ready');
    };

    script.onerror = () => {
      settled = true;
      window.clearTimeout(fallbackTimer);
      setLoadState('error');
    };

    container.appendChild(script);

    return () => {
      window.clearTimeout(fallbackTimer);
      container.innerHTML = '';
    };
    // Intentionally keep interval as initial value so user actions inside TradingView aren't reset on minor re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDarkTheme, reloadNonce, symbol]);

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-2 sm:inset-3 z-50 flex flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl dark:border-[#2B3139] dark:bg-[#0B0E11]'
          : 'flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white dark:border-[#1E293B] dark:bg-[#0B0E11]'
      }
    >
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-3.5 py-2 dark:border-[#2B3139]">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-display font-bold text-slate-900 dark:text-[#EAECEF]">
            TradingView · {symbol}
          </span>
          <span className="hidden text-[11px] text-slate-500 dark:text-[#848E9C] sm:inline">
            Chart Resmi TradingView / Binance (Timeframe, Indikator &amp; Drawing Lengkap)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {onFallbackToLocalChart && (
            <button
              type="button"
              onClick={onFallbackToLocalChart}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#B7BDC6] dark:hover:text-[#EAECEF] whitespace-nowrap"
            >
              Mode Chart Lokal
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Muat Ulang Widget TradingView"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#848E9C] dark:hover:text-[#EAECEF]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Perkecil Grafik' : 'Perluas Layar Penuh'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#848E9C] dark:hover:text-[#EAECEF]"
          >
            {isExpanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* TradingView Widget Host */}
      <div
        className={`relative flex-1 w-full ${
          isExpanded ? 'min-h-[420px] sm:min-h-[500px]' : 'h-[380px] sm:h-[540px] lg:h-[580px]'
        }`}
      >
        <div
          ref={hostRef}
          className="tradingview-widget-container h-full w-full"
        />

        {loadState === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/75 text-xs text-slate-600 dark:bg-[#0B0E11]/80 dark:text-[#848E9C]">
            <RefreshCw className="h-5 w-5 animate-spin text-amber-500 dark:text-[#F0B90B]" />
            <span>Memuat TradingView Advanced Chart (BINANCE:BTCUSDT)...</span>
          </div>
        )}

        {loadState === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/95 p-6 text-center dark:bg-[#0B0E11]/95">
            <AlertCircle className="h-7 w-7 text-amber-500" />
            <div className="max-w-sm space-y-1">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#EAECEF]">
                Widget TradingView Tidak Dapat Dimuat
              </p>
              <p className="text-xs text-slate-500 dark:text-[#848E9C]">
                Koneksi ke s3.tradingview.com mungkin terblokir oleh ekstensi browser atau jaringan. Anda tetap bisa menggunakan chart Binance lokal.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#EAECEF]"
              >
                Coba Muat Ulang
              </button>
              {onFallbackToLocalChart && (
                <button
                  type="button"
                  onClick={onFallbackToLocalChart}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Pakai Chart Lokal Binance
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
