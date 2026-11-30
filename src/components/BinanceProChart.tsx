import {
  ArrowUpRight,
  BarChart2,
  CandlestickChart,
  ChevronDown,
  Crosshair,
  Layers,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import {
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ChartAnchorPoint,
  ChartDrawingObject,
  ChartDrawingTool,
  ChartStyleKind,
  InternalMarketPair,
  MarketCandlePoint,
  MarketChartTimeframe,
} from '../types/masternode';
import {
  DEFAULT_INDICATORS,
  DRAWING_COLORS,
  FIB_LEVELS,
  MORE_TIMEFRAMES,
  QUICK_TIMEFRAMES,
  type IndicatorSettings,
  computeBollinger,
  computeEMA,
  computeHeikinAshi,
  computeMACD,
  computeRSI,
  computeSMA,
  distancePointToSegment,
  formatAxisTime,
  formatCompactVolume,
  formatFullTimestamp,
  formatPriceExact,
  getTimeframeDurationMs,
} from '../utils/chartIndicators';

interface BinanceProChartProps {
  pair: InternalMarketPair;
  candles: MarketCandlePoint[];
  timeframe: MarketChartTimeframe;
  onChangeTimeframe: (tf: MarketChartTimeframe) => void;
  livePrice: number | null;
  isLoading: boolean;
  wsConnected: boolean;
  onSelectPriceForLimit?: (price: number) => void;
}

export function BinanceProChart({
  pair,
  candles,
  timeframe,
  onChangeTimeframe,
  livePrice,
  isLoading,
  wsConnected,
  onSelectPriceForLimit,
}: BinanceProChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true
  );
  const [chartSize, setChartSize] = useState({width: 720, height: 470});
  const [isExpanded, setIsExpanded] = useState(false);

  const [chartStyle, setChartStyle] = useState<ChartStyleKind>('candles');
  const [showMoreTf, setShowMoreTf] = useState(false);
  const [showIndicatorsMenu, setShowIndicatorsMenu] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showMobileTools, setShowMobileTools] = useState(false);

  const [indicators, setIndicators] = useState<IndicatorSettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_INDICATORS;
    try {
      const raw = window.localStorage.getItem('bossx_chart_indicators_v1');
      if (raw) {
        return {...DEFAULT_INDICATORS, ...JSON.parse(raw)};
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_INDICATORS;
  });

  const [activeTool, setActiveTool] = useState<ChartDrawingTool>('crosshair');
  const [magnetEnabled, setMagnetEnabled] = useState(true);
  const [activeColor, setActiveColor] = useState(DRAWING_COLORS[0].hex);

  const storageDrawingKey = `bossx_chart_drawings_${pair.replace('/', '_')}`;
  const [drawings, setDrawings] = useState<ChartDrawingObject[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(storageDrawingKey);
      return raw ? (JSON.parse(raw) as ChartDrawingObject[]) : [];
    } catch {
      return [];
    }
  });
  const [pendingPoint, setPendingPoint] = useState<ChartAnchorPoint | null>(null);
  const [rulerStart, setRulerStart] = useState<ChartAnchorPoint | null>(null);
  const [rulerEnd, setRulerEnd] = useState<ChartAnchorPoint | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);

  // Viewport: visibleBars and rightOffset (how many bars from the right edge we are panned back)
  const [visibleBars, setVisibleBars] = useState<number>(72);
  const [rightOffset, setRightOffset] = useState<number>(0);

  // Pointer & Pan interaction
  const [pointerPos, setPointerPos] = useState<{x: number; y: number} | null>(
    null
  );
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<ChartAnchorPoint | null>(null);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startOffset: number;
    moved: boolean;
  }>({active: false, startX: 0, startOffset: 0, moved: false});
  const touchGestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    axisLock: 'none' | 'horizontal' | 'vertical';
    startOffset: number;
    startPinchDist: number;
    startVisibleBars: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    axisLock: 'none',
    startOffset: 0,
    startPinchDist: 0,
    startVisibleBars: 72,
  });

  // Live countdown ticker for Binance current candle close time
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Watch HTML .dark theme class changes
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

  // Load drawings when pair switches
  useEffect(() => {
    setPendingPoint(null);
    setRulerStart(null);
    setRulerEnd(null);
    setSelectedDrawingId(null);
    setRightOffset(0);
    try {
      const raw = window.localStorage.getItem(storageDrawingKey);
      setDrawings(raw ? (JSON.parse(raw) as ChartDrawingObject[]) : []);
    } catch {
      setDrawings([]);
    }
  }, [storageDrawingKey]);

  // Persist drawings
  useEffect(() => {
    try {
      window.localStorage.setItem(storageDrawingKey, JSON.stringify(drawings));
    } catch {
      // Ignore storage quota
    }
  }, [drawings, storageDrawingKey]);

  // Persist indicators
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'bossx_chart_indicators_v1',
        JSON.stringify(indicators)
      );
    } catch {
      // Ignore
    }
  }, [indicators]);

  // Delete selected drawing via Delete / Backspace key & Escape to cancel pending
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingPoint(null);
        setRulerStart(null);
        setRulerEnd(null);
        setSelectedDrawingId(null);
        setActiveTool('crosshair');
        setShowMoreTf(false);
        setShowIndicatorsMenu(false);
        setShowColorMenu(false);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedDrawingId &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        setDrawings((prev) => prev.filter((d) => d.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDrawingId]);

  // Observe canvas wrapper size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 180) {
        setChartSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isExpanded]);

  const seriesCandles = useMemo(() => {
    if (chartStyle === 'heikin') {
      return computeHeikinAshi(candles);
    }
    return candles;
  }, [candles, chartStyle]);

  // Precompute indicators across entire series
  const indicatorData = useMemo(() => {
    const closes = seriesCandles.map((c) => c.close);
    const volumes = seriesCandles.map((c) => c.volume);
    return {
      ma7: computeSMA(closes, 7),
      ma25: computeSMA(closes, 25),
      ma99: computeSMA(closes, 99),
      ema7: computeEMA(closes, 7),
      ema25: computeEMA(closes, 25),
      ema99: computeEMA(closes, 99),
      boll: computeBollinger(closes, 20, 2),
      mavol5: computeSMA(volumes, 5),
      mavol10: computeSMA(volumes, 10),
      macd: computeMACD(closes),
      rsi6: computeRSI(closes, 6),
      rsi12: computeRSI(closes, 12),
      rsi14: computeRSI(closes, 14),
    };
  }, [seriesCandles]);

  // Slice visible slice based on visibleBars and rightOffset
  const sliceWindow = useMemo(() => {
    const total = seriesCandles.length;
    if (total === 0) {
      return {startIdx: 0, endIdx: 0, visibleCount: 0};
    }
    const clampedBars = Math.min(total, Math.max(18, visibleBars));
    const maxOffset = Math.max(0, total - clampedBars);
    const clampedOffset = Math.min(maxOffset, Math.max(0, rightOffset));
    const endIdx = total - clampedOffset;
    const startIdx = Math.max(0, endIdx - clampedBars);
    return {
      startIdx,
      endIdx,
      visibleCount: Math.max(1, endIdx - startIdx),
    };
  }, [rightOffset, seriesCandles.length, visibleBars]);

  // Layout coordinates for panes
  const layoutGeometry = useMemo(() => {
    const W = chartSize.width;
    const H = chartSize.height;
    const rightAxisW = W < 440 ? 64 : 78;
    const timeAxisH = 26;
    const topPad = 14;
    const plotW = Math.max(120, W - rightAxisW);

    const activeSubPanes: Array<'vol' | 'macd' | 'rsi'> = [];
    if (indicators.vol) activeSubPanes.push('vol');
    if (indicators.macd) activeSubPanes.push('macd');
    if (indicators.rsi) activeSubPanes.push('rsi');

    const subPaneTotalRatio = activeSubPanes.length * 0.16;
    const usableH = Math.max(180, H - topPad - timeAxisH);
    const mainH = Math.floor(usableH * (1 - subPaneTotalRatio));
    const singleSubH =
      activeSubPanes.length > 0
        ? Math.floor((usableH - mainH) / activeSubPanes.length)
        : 0;

    const mainTop = topPad;
    const mainBottom = mainTop + mainH;

    const subRects: Record<
      'vol' | 'macd' | 'rsi',
      {top: number; bottom: number; height: number} | null
    > = {vol: null, macd: null, rsi: null};

    activeSubPanes.forEach((pane, idx) => {
      const top = mainBottom + idx * singleSubH + 4;
      const bottom = mainBottom + (idx + 1) * singleSubH;
      subRects[pane] = {
        top,
        bottom,
        height: Math.max(24, bottom - top),
      };
    });

    return {
      W,
      H,
      plotW,
      rightAxisW,
      timeAxisH,
      mainTop,
      mainBottom,
      mainH,
      subRects,
    };
  }, [chartSize.height, chartSize.width, indicators.macd, indicators.rsi, indicators.vol]);

  // Main price scale range for visible bars (+ visible MA/EMA/BOLL)
  const priceBounds = useMemo(() => {
    const {startIdx, endIdx} = sliceWindow;
    if (endIdx <= startIdx) return null;

    let minVal = Infinity;
    let maxVal = -Infinity;

    for (let i = startIdx; i < endIdx; i += 1) {
      const c = seriesCandles[i];
      if (c.low < minVal) minVal = c.low;
      if (c.high > maxVal) maxVal = c.high;

      if (indicators.ma) {
        for (const arr of [indicatorData.ma7, indicatorData.ma25, indicatorData.ma99]) {
          const v = arr[i];
          if (v !== null) {
            if (v < minVal) minVal = v;
            if (v > maxVal) maxVal = v;
          }
        }
      }
      if (indicators.ema) {
        for (const arr of [indicatorData.ema7, indicatorData.ema25, indicatorData.ema99]) {
          const v = arr[i];
          if (v !== null) {
            if (v < minVal) minVal = v;
            if (v > maxVal) maxVal = v;
          }
        }
      }
      if (indicators.boll) {
        const up = indicatorData.boll.upper[i];
        const dn = indicatorData.boll.lower[i];
        if (up !== null && up > maxVal) maxVal = up;
        if (dn !== null && dn < minVal) minVal = dn;
      }
    }

    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return null;
    const isFlat = maxVal - minVal < 1e-9;
    const span = isFlat
      ? Math.max(minVal * 0.01, 0.005)
      : Math.max(maxVal - minVal, minVal * 0.002, 0.0001);
    const padMin = isFlat ? minVal - span * 0.5 : minVal - span * 0.09;
    const padMax = isFlat ? maxVal + span * 0.5 : maxVal + span * 0.11;
    return {
      min: padMin,
      max: padMax,
      span: padMax - padMin,
    };
  }, [indicatorData, indicators.boll, indicators.ema, indicators.ma, seriesCandles, sliceWindow]);

  // Coordinate converters
  const toX = useCallback(
    (globalIdx: number) => {
      const {startIdx, visibleCount} = sliceWindow;
      // Leave slight right-side future margin (5% of visible candles) like Binance
      const effectiveCols = visibleCount + Math.max(2, Math.round(visibleCount * 0.04));
      const stepW = layoutGeometry.plotW / Math.max(1, effectiveCols);
      return (globalIdx - startIdx + 0.5) * stepW;
    },
    [layoutGeometry.plotW, sliceWindow]
  );

  const timeToX = useCallback(
    (timeMs: number) => {
      if (seriesCandles.length === 0) return 0;
      const tfMs = getTimeframeDurationMs(timeframe);
      // Find closest candle or interpolate by timeframe
      for (let i = 0; i < seriesCandles.length; i += 1) {
        if (seriesCandles[i].timeMs === timeMs) {
          return toX(i);
        }
        if (i < seriesCandles.length - 1) {
          const t0 = seriesCandles[i].timeMs;
          const t1 = seriesCandles[i + 1].timeMs;
          if (timeMs > t0 && timeMs < t1) {
            const frac = (timeMs - t0) / Math.max(1, t1 - t0);
            return toX(i + frac);
          }
        }
      }
      const first = seriesCandles[0];
      if (timeMs < first.timeMs) {
        const diffBars = (first.timeMs - timeMs) / Math.max(1, tfMs);
        return toX(-diffBars);
      }
      const lastIdx = seriesCandles.length - 1;
      const last = seriesCandles[lastIdx];
      const diffBars = (timeMs - last.timeMs) / Math.max(1, tfMs);
      return toX(lastIdx + diffBars);
    },
    [seriesCandles, timeframe, toX]
  );

  const priceToY = useCallback(
    (price: number) => {
      if (!priceBounds) return layoutGeometry.mainTop;
      const ratio = (priceBounds.max - price) / priceBounds.span;
      return layoutGeometry.mainTop + ratio * layoutGeometry.mainH;
    },
    [layoutGeometry.mainH, layoutGeometry.mainTop, priceBounds]
  );

  const yToPrice = useCallback(
    (y: number) => {
      if (!priceBounds) return 0;
      const clampedY = Math.max(
        layoutGeometry.mainTop,
        Math.min(layoutGeometry.mainBottom, y)
      );
      const ratio =
        (clampedY - layoutGeometry.mainTop) / Math.max(1, layoutGeometry.mainH);
      return priceBounds.max - ratio * priceBounds.span;
    },
    [layoutGeometry.mainBottom, layoutGeometry.mainH, layoutGeometry.mainTop, priceBounds]
  );

  const xToBarIndex = useCallback(
    (x: number) => {
      const {startIdx, visibleCount} = sliceWindow;
      const effectiveCols =
        visibleCount + Math.max(2, Math.round(visibleCount * 0.04));
      const stepW = layoutGeometry.plotW / Math.max(1, effectiveCols);
      const rawIdx = startIdx + Math.floor(x / Math.max(0.01, stepW));
      return Math.max(0, Math.min(seriesCandles.length - 1, rawIdx));
    },
    [layoutGeometry.plotW, seriesCandles.length, sliceWindow]
  );

  const resolveAnchorFromPointer = useCallback(
    (x: number, y: number): ChartAnchorPoint | null => {
      if (seriesCandles.length === 0 || !priceBounds) return null;
      const {startIdx, visibleCount} = sliceWindow;
      const effectiveCols =
        visibleCount + Math.max(2, Math.round(visibleCount * 0.04));
      const stepW = layoutGeometry.plotW / Math.max(1, effectiveCols);
      const floatIdx = startIdx + x / Math.max(0.01, stepW) - 0.5;
      const nearestIdx = Math.max(
        0,
        Math.min(seriesCandles.length - 1, Math.round(floatIdx))
      );
      const candle = seriesCandles[nearestIdx];

      let price = yToPrice(y);
      let timeMs = candle.timeMs;

      if (floatIdx > seriesCandles.length - 1) {
        const tfMs = getTimeframeDurationMs(timeframe);
        timeMs =
          seriesCandles[seriesCandles.length - 1].timeMs +
          Math.round(floatIdx - (seriesCandles.length - 1)) * tfMs;
      }

      if (magnetEnabled && activeTool !== 'crosshair') {
        const candidates = [candle.high, candle.low, candle.open, candle.close];
        let best = price;
        let bestDistPx = Infinity;
        for (const p of candidates) {
          const distPx = Math.abs(priceToY(p) - y);
          if (distPx < bestDistPx) {
            bestDistPx = distPx;
            best = p;
          }
        }
        if (bestDistPx <= 26) {
          price = best;
        }
        timeMs = candle.timeMs;
      }

      return {timeMs, price};
    },
    [
      activeTool,
      layoutGeometry.plotW,
      magnetEnabled,
      priceBounds,
      priceToY,
      seriesCandles,
      sliceWindow,
      timeframe,
      yToPrice,
    ]
  );

  // Resize canvas backing buffer only when geometry or series presence changes
  const hasCandles = seriesCandles.length > 0;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasCandles) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(layoutGeometry.W * dpr);
    const targetH = Math.floor(layoutGeometry.H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    canvas.style.width = `${layoutGeometry.W}px`;
    canvas.style.height = `${layoutGeometry.H}px`;
  }, [hasCandles, layoutGeometry.H, layoutGeometry.W]);

  // Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !priceBounds || seriesCandles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const {W, H, plotW, rightAxisW, mainTop, mainBottom, mainH, subRects} =
      layoutGeometry;
    const targetW = Math.floor(W * dpr);
    const targetH = Math.floor(H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = isDarkTheme
      ? {
          bg: '#0B0E11',
          grid: 'rgba(255, 255, 255, 0.05)',
          divider: 'rgba(255, 255, 255, 0.10)',
          axisText: '#848E9C',
          crosshair: 'rgba(132, 142, 156, 0.65)',
          crosshairLabelBg: '#2B3139',
          crosshairLabelText: '#EAECEF',
          up: '#0ECB81',
          down: '#F6465D',
          lineStroke: '#F0B90B',
          lineFillTop: 'rgba(240, 185, 11, 0.24)',
          lineFillBottom: 'rgba(240, 185, 11, 0.01)',
          bollFill: 'rgba(41, 182, 246, 0.07)',
          paneLabelBg: 'rgba(11, 14, 17, 0.8)',
        }
      : {
          bg: '#FFFFFF',
          grid: 'rgba(15, 23, 42, 0.055)',
          divider: 'rgba(15, 23, 42, 0.12)',
          axisText: '#64748B',
          crosshair: 'rgba(100, 116, 139, 0.65)',
          crosshairLabelBg: '#1E293B',
          crosshairLabelText: '#F8FAFC',
          up: '#0ECB81',
          down: '#F6465D',
          lineStroke: '#C99400',
          lineFillTop: 'rgba(201, 148, 0, 0.22)',
          lineFillBottom: 'rgba(201, 148, 0, 0.01)',
          bollFill: 'rgba(2, 132, 199, 0.07)',
          paneLabelBg: 'rgba(255, 255, 255, 0.85)',
        };

    // Background fill
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, W, H);

    const {startIdx, endIdx, visibleCount} = sliceWindow;
    const effectiveCols =
      visibleCount + Math.max(2, Math.round(visibleCount * 0.04));
    const stepW = plotW / Math.max(1, effectiveCols);
    const candleW = Math.max(2, Math.min(14, stepW * 0.68));

    // Horizontal gridlines & Right Price Axis labels
    ctx.font = '11px "IBM Plex Sans", sans-serif';
    ctx.textBaseline = 'middle';
    const gridSteps = 5;
    for (let g = 0; g <= gridSteps; g += 1) {
      const ratio = g / gridSteps;
      const y = Math.round(mainTop + ratio * mainH) + 0.5;
      const priceVal = priceBounds.max - ratio * priceBounds.span;

      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();

      ctx.fillStyle = palette.axisText;
      ctx.textAlign = 'left';
      ctx.fillText(formatPriceExact(pair, priceVal), plotW + 8, y);
    }

    // Vertical time gridlines & bottom timestamps
    const timeTickStep = Math.max(1, Math.floor(visibleCount / 6));
    for (let i = startIdx; i < endIdx; i += timeTickStep) {
      const x = Math.round(toX(i)) + 0.5;
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, mainTop);
      ctx.lineTo(x, H - 26);
      ctx.stroke();

      ctx.fillStyle = palette.axisText;
      ctx.textAlign = 'center';
      ctx.fillText(
        formatAxisTime(seriesCandles[i].timeMs, timeframe),
        x,
        H - 12
      );
    }

    // Main pane clip
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, mainTop - 4, plotW, mainH + 8);
    ctx.clip();

    // Bollinger Band Fill & Lines
    if (indicators.boll) {
      ctx.fillStyle = palette.bollFill;
      ctx.beginPath();
      let started = false;
      const lowerPoints: Array<{x: number; y: number}> = [];
      for (let i = startIdx; i < endIdx; i += 1) {
        const up = indicatorData.boll.upper[i];
        const dn = indicatorData.boll.lower[i];
        if (up === null || dn === null) continue;
        const x = toX(i);
        const yUp = priceToY(up);
        const yDn = priceToY(dn);
        if (!started) {
          ctx.moveTo(x, yUp);
          started = true;
        } else {
          ctx.lineTo(x, yUp);
        }
        lowerPoints.push({x, y: yDn});
      }
      for (let k = lowerPoints.length - 1; k >= 0; k -= 1) {
        ctx.lineTo(lowerPoints[k].x, lowerPoints[k].y);
      }
      ctx.closePath();
      ctx.fill();

      const drawOverlayLine = (
        arr: Array<number | null>,
        color: string,
        width = 1.2
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        let on = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = arr[i];
          if (val === null) continue;
          const x = toX(i);
          const y = priceToY(val);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };

      drawOverlayLine(indicatorData.boll.upper, '#F0B90B', 1.15);
      drawOverlayLine(indicatorData.boll.middle, '#E040FB', 1.15);
      drawOverlayLine(indicatorData.boll.lower, '#29B6F6', 1.15);
    }

    // Price Series (Candles / Hollow / Line-Area / Heikin Ashi)
    if (chartStyle === 'line') {
      const grad = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
      grad.addColorStop(0, palette.lineFillTop);
      grad.addColorStop(1, palette.lineFillBottom);

      ctx.beginPath();
      let firstX = toX(startIdx);
      let lastX = firstX;
      for (let i = startIdx; i < endIdx; i += 1) {
        const x = toX(i);
        const y = priceToY(seriesCandles[i].close);
        if (i === startIdx) {
          firstX = x;
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }
      ctx.strokeStyle = palette.lineStroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(lastX, mainBottom);
      ctx.lineTo(firstX, mainBottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    } else {
      for (let i = startIdx; i < endIdx; i += 1) {
        const c = seriesCandles[i];
        const cx = toX(i);
        const yHigh = priceToY(c.high);
        const yLow = priceToY(c.low);
        const yOpen = priceToY(c.open);
        const yClose = priceToY(c.close);
        const isUp = c.close >= c.open;
        const color = isUp ? palette.up : palette.down;
        const rectTop = Math.min(yOpen, yClose);
        const rectH = Math.max(1.5, Math.abs(yClose - yOpen));

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx, yHigh);
        ctx.lineTo(cx, yLow);
        ctx.stroke();

        if (chartStyle === 'hollow' && isUp) {
          ctx.fillStyle = palette.bg;
          ctx.fillRect(cx - candleW / 2, rectTop, candleW, rectH);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(cx - candleW / 2, rectTop, candleW, rectH);
        } else {
          ctx.fillStyle = color;
          ctx.fillRect(cx - candleW / 2, rectTop, candleW, rectH);
        }
      }
    }

    // MA & EMA lines
    const plotSeriesLine = (arr: Array<number | null>, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i += 1) {
        const val = arr[i];
        if (val === null) continue;
        const x = toX(i);
        const y = priceToY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    };

    if (indicators.ma) {
      plotSeriesLine(indicatorData.ma7, '#F0B90B');
      plotSeriesLine(indicatorData.ma25, '#E040FB');
      plotSeriesLine(indicatorData.ma99, '#29B6F6');
    }
    if (indicators.ema) {
      plotSeriesLine(indicatorData.ema7, '#FF9800');
      plotSeriesLine(indicatorData.ema25, '#EC4899');
      plotSeriesLine(indicatorData.ema99, '#00E5FF');
    }

    // Render Saved Drawings + In-Progress Preview
    const renderDrawing = (
      item: Pick<ChartDrawingObject, 'id' | 'tool' | 'color' | 'p1' | 'p2'>,
      isPreview = false
    ) => {
      const isSelected = !isPreview && item.id === selectedDrawingId;
      const x1 = timeToX(item.p1.timeMs);
      const y1 = priceToY(item.p1.price);
      const x2 = timeToX(item.p2.timeMs);
      const y2 = priceToY(item.p2.price);

      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = isSelected ? 2.4 : 1.7;
      if (isPreview) ctx.setLineDash([4, 4]);

      if (item.tool === 'horizontal') {
        ctx.setLineDash(isPreview ? [4, 4] : [6, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y1);
        ctx.lineTo(plotW, y1);
        ctx.stroke();

        // Anchor dot
        ctx.setLineDash([]);
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(x1, y1, isSelected ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.tool === 'trendline') {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = item.color;
        for (const pt of [
          {x: x1, y: y1},
          {x: x2, y: y2},
        ]) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.5 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (item.tool === 'ray') {
        const dx = x2 - x1;
        const dy = y2 - y1;
        let endX = x2;
        let endY = y2;
        if (Math.abs(dx) > 0.5) {
          const factor = (plotW - x1) / dx;
          if (factor > 0) {
            endX = plotW;
            endY = y1 + dy * factor;
          }
        }
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = item.color;
        for (const pt of [
          {x: x1, y: y1},
          {x: x2, y: y2},
        ]) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.5 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (item.tool === 'zone') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.max(4, Math.abs(x2 - x1));
        const rh = Math.max(4, Math.abs(y2 - y1));
        ctx.fillStyle = `${item.color}22`;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      } else if (item.tool === 'fibonacci') {
        const leftX = Math.min(x1, x2);
        const rightX = Math.max(leftX + 90, Math.max(x1, x2));
        const pHigh = item.p1.price;
        const pLow = item.p2.price;
        const diff = pLow - pHigh;

        // Diagonal guide
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();

        const fibColors = [
          '#848E9C',
          '#F6465D',
          '#F0B90B',
          '#0ECB81',
          '#22D3EE',
          '#A855F7',
          '#848E9C',
        ];
        ctx.font = '10px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'left';

        FIB_LEVELS.forEach((lvl, idx) => {
          const lvlPrice = pHigh + diff * lvl.ratio;
          const ly = priceToY(lvlPrice);
          const col = fibColors[idx % fibColors.length];
          ctx.strokeStyle = col;
          ctx.lineWidth = lvl.ratio === 0.618 || lvl.ratio === 0.5 ? 1.5 : 1;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(leftX, ly);
          ctx.lineTo(Math.min(plotW, rightX), ly);
          ctx.stroke();

          ctx.fillStyle = col;
          ctx.fillText(
            `${lvl.label} ($${formatPriceExact(pair, lvlPrice)})`,
            leftX + 4,
            ly - 7
          );
        });
      }
      ctx.restore();
    };

    for (const d of drawings) {
      renderDrawing(d, false);
    }

    if (
      pendingPoint &&
      hoverAnchor &&
      activeTool !== 'crosshair' &&
      activeTool !== 'horizontal' &&
      activeTool !== 'ruler'
    ) {
      renderDrawing(
        {
          id: 'preview',
          tool: activeTool,
          color: activeColor,
          p1: pendingPoint,
          p2: hoverAnchor,
        },
        true
      );
    }

    // Ruler measurement overlay
    const activeRulerEnd = rulerEnd ?? (rulerStart ? hoverAnchor : null);
    if (rulerStart && activeRulerEnd) {
      const rx1 = timeToX(rulerStart.timeMs);
      const ry1 = priceToY(rulerStart.price);
      const rx2 = timeToX(activeRulerEnd.timeMs);
      const ry2 = priceToY(activeRulerEnd.price);
      const pct =
        rulerStart.price > 0
          ? ((activeRulerEnd.price - rulerStart.price) / rulerStart.price) * 100
          : 0;
      const delta = activeRulerEnd.price - rulerStart.price;
      const isPos = delta >= 0;

      ctx.save();
      ctx.fillStyle = isPos
        ? 'rgba(14, 203, 129, 0.16)'
        : 'rgba(246, 70, 93, 0.16)';
      ctx.strokeStyle = isPos ? '#0ECB81' : '#F6465D';
      ctx.lineWidth = 1.4;
      ctx.fillRect(
        Math.min(rx1, rx2),
        Math.min(ry1, ry2),
        Math.abs(rx2 - rx1),
        Math.abs(ry2 - ry1)
      );
      ctx.strokeRect(
        Math.min(rx1, rx2),
        Math.min(ry1, ry2),
        Math.abs(rx2 - rx1),
        Math.abs(ry2 - ry1)
      );

      const boxText = `${delta >= 0 ? '+' : ''}${formatPriceExact(pair, delta)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      const boxW = Math.max(150, boxText.length * 7.2 + 16);
      const boxX = Math.min(plotW - boxW - 6, Math.max(6, (rx1 + rx2) / 2 - boxW / 2));
      const boxY = Math.max(mainTop + 8, Math.min(ry1, ry2) - 26);
      ctx.fillStyle = isPos ? '#0ECB81' : '#F6465D';
      ctx.fillRect(boxX, boxY, boxW, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(boxText, boxX + boxW / 2, boxY + 11);
      ctx.restore();
    }

    // Current Live Price Dashed Line
    const latestCandle = seriesCandles[seriesCandles.length - 1];
    const refPrice = livePrice ?? latestCandle?.close ?? null;
    if (refPrice !== null) {
      const yNow = priceToY(refPrice);
      const isBullNow =
        latestCandle ? refPrice >= latestCandle.open : true;
      const nowCol = isBullNow ? palette.up : palette.down;
      ctx.save();
      ctx.strokeStyle = nowCol;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yNow);
      ctx.lineTo(plotW, yNow);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // End main pane clip

    // Horizontal line price tags on Right Price Axis
    for (const d of drawings) {
      if (d.tool === 'horizontal') {
        const yTag = priceToY(d.p1.price);
        if (yTag >= mainTop && yTag <= mainBottom) {
          ctx.fillStyle = d.color;
          ctx.fillRect(plotW + 2, yTag - 9, rightAxisW - 4, 18);
          ctx.fillStyle = '#0B0E11';
          ctx.font = 'bold 10px "IBM Plex Sans", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(formatPriceExact(pair, d.p1.price), plotW + 6, yTag);
        }
      }
    }

    // Current Price + Candle Countdown Badge on Right Price Axis
    if (refPrice !== null) {
      const yNow = Math.max(
        mainTop + 12,
        Math.min(mainBottom - 14, priceToY(refPrice))
      );
      const isBullNow = latestCandle ? refPrice >= latestCandle.open : true;
      const badgeColor = isBullNow ? palette.up : palette.down;

      const tfMs = getTimeframeDurationMs(timeframe);
      const candleStart = latestCandle?.timeMs ?? nowMs;
      const remainMs = Math.max(0, candleStart + tfMs - nowMs);
      const totalSec = Math.floor(remainMs / 1000);
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      const countdownStr =
        hrs > 0
          ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
          : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      ctx.fillStyle = badgeColor;
      ctx.fillRect(plotW + 1, yNow - 11, rightAxisW - 2, 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10.5px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(formatPriceExact(pair, refPrice), plotW + 6, yNow - 2);
      ctx.font = '10px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(countdownStr, plotW + 6, yNow + 11);
    }

    // Sub-pane 1: VOLUME
    if (subRects.vol) {
      const r = subRects.vol;
      ctx.strokeStyle = palette.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, r.top - 2);
      ctx.lineTo(W, r.top - 2);
      ctx.stroke();

      let maxVol = 1;
      for (let i = startIdx; i < endIdx; i += 1) {
        if (seriesCandles[i].volume > maxVol) maxVol = seriesCandles[i].volume;
      }

      const barHMax = Math.max(12, r.height - 16);
      for (let i = startIdx; i < endIdx; i += 1) {
        const c = seriesCandles[i];
        const cx = toX(i);
        const barH = (c.volume / maxVol) * barHMax;
        ctx.fillStyle =
          c.close >= c.open
            ? 'rgba(14, 203, 129, 0.55)'
            : 'rgba(246, 70, 93, 0.55)';
        ctx.fillRect(cx - candleW / 2, r.bottom - barH - 2, candleW, barH);
      }

      // MAVOL(5) & MAVOL(10)
      const drawVolLine = (arr: Array<number | null>, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        let on = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = arr[i];
          if (val === null) continue;
          const x = toX(i);
          const y = r.bottom - 2 - (val / maxVol) * barHMax;
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawVolLine(indicatorData.mavol5, '#F0B90B');
      drawVolLine(indicatorData.mavol10, '#E040FB');

      // Right axis max vol & top label
      const activeIdx = hoverIndex ?? seriesCandles.length - 1;
      const activeVol = seriesCandles[activeIdx]?.volume ?? 0;
      ctx.fillStyle = palette.axisText;
      ctx.font = '10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `VOL: ${formatCompactVolume(activeVol)}`,
        8,
        r.top + 8
      );
      ctx.fillText(formatCompactVolume(maxVol), plotW + 8, r.top + 10);
    }

    // Sub-pane 2: MACD (12, 26, 9)
    if (subRects.macd) {
      const r = subRects.macd;
      ctx.strokeStyle = palette.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, r.top - 2);
      ctx.lineTo(W, r.top - 2);
      ctx.stroke();

      let absMax = 0.0001;
      for (let i = startIdx; i < endIdx; i += 1) {
        for (const v of [
          indicatorData.macd.dif[i],
          indicatorData.macd.dea[i],
          indicatorData.macd.hist[i],
        ]) {
          if (v !== null && Math.abs(v) > absMax) absMax = Math.abs(v);
        }
      }
      const midY = r.top + 12 + (r.height - 16) / 2;
      const halfSpanPx = Math.max(8, (r.height - 18) / 2);

      // Zero baseline
      ctx.strokeStyle = palette.grid;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(plotW, midY);
      ctx.stroke();

      // MACD Histogram
      for (let i = startIdx; i < endIdx; i += 1) {
        const hVal = indicatorData.macd.hist[i];
        if (hVal === null) continue;
        const cx = toX(i);
        const pxH = (hVal / absMax) * halfSpanPx;
        ctx.fillStyle =
          hVal >= 0 ? 'rgba(14, 203, 129, 0.7)' : 'rgba(246, 70, 93, 0.7)';
        if (pxH >= 0) {
          ctx.fillRect(cx - candleW / 2, midY - pxH, candleW, pxH);
        } else {
          ctx.fillRect(cx - candleW / 2, midY, candleW, -pxH);
        }
      }

      const drawMacdLine = (arr: Array<number | null>, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        let on = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = arr[i];
          if (val === null) continue;
          const x = toX(i);
          const y = midY - (val / absMax) * halfSpanPx;
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawMacdLine(indicatorData.macd.dif, '#F0B90B');
      drawMacdLine(indicatorData.macd.dea, '#E040FB');

      const idx = hoverIndex ?? seriesCandles.length - 1;
      const difV = indicatorData.macd.dif[idx];
      const deaV = indicatorData.macd.dea[idx];
      const histV = indicatorData.macd.hist[idx];

      ctx.font = '10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.axisText;
      ctx.fillText('MACD(12,26,9)', 8, r.top + 8);
      ctx.fillStyle = '#F0B90B';
      ctx.fillText(
        `DIF:${difV !== null ? difV.toFixed(2) : '--'}`,
        104,
        r.top + 8
      );
      ctx.fillStyle = '#E040FB';
      ctx.fillText(
        `DEA:${deaV !== null ? deaV.toFixed(2) : '--'}`,
        180,
        r.top + 8
      );
      ctx.fillStyle = (histV ?? 0) >= 0 ? palette.up : palette.down;
      ctx.fillText(
        `MACD:${histV !== null ? histV.toFixed(2) : '--'}`,
        256,
        r.top + 8
      );
    }

    // Sub-pane 3: RSI (6, 12, 14)
    if (subRects.rsi) {
      const r = subRects.rsi;
      ctx.strokeStyle = palette.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, r.top - 2);
      ctx.lineTo(W, r.top - 2);
      ctx.stroke();

      const rsiToY = (val: number) =>
        r.bottom - 4 - (Math.max(0, Math.min(100, val)) / 100) * (r.height - 16);

      // 70 / 30 reference dashed lines
      ctx.save();
      ctx.strokeStyle = palette.grid;
      ctx.setLineDash([3, 3]);
      for (const lvl of [70, 30]) {
        const ly = rsiToY(lvl);
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(plotW, ly);
        ctx.stroke();

        ctx.fillStyle = palette.axisText;
        ctx.font = '9.5px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(String(lvl), plotW + 8, ly);
      }
      ctx.restore();

      const drawRsiLine = (arr: Array<number | null>, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let on = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = arr[i];
          if (val === null) continue;
          const x = toX(i);
          const y = rsiToY(val);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawRsiLine(indicatorData.rsi6, '#F0B90B');
      drawRsiLine(indicatorData.rsi12, '#E040FB');
      drawRsiLine(indicatorData.rsi14, '#29B6F6');

      const idx = hoverIndex ?? seriesCandles.length - 1;
      const r6 = indicatorData.rsi6[idx];
      const r12 = indicatorData.rsi12[idx];
      const r14 = indicatorData.rsi14[idx];
      ctx.font = '10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F0B90B';
      ctx.fillText(`RSI(6):${r6 !== null ? r6.toFixed(1) : '--'}`, 8, r.top + 8);
      ctx.fillStyle = '#E040FB';
      ctx.fillText(
        `RSI(12):${r12 !== null ? r12.toFixed(1) : '--'}`,
        90,
        r.top + 8
      );
      ctx.fillStyle = '#29B6F6';
      ctx.fillText(
        `RSI(14):${r14 !== null ? r14.toFixed(1) : '--'}`,
        178,
        r.top + 8
      );
    }

    // Right Price Axis Divider & Time Axis Divider
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotW + 0.5, 0);
    ctx.lineTo(plotW + 0.5, H - 26);
    ctx.moveTo(0, H - 26.5);
    ctx.lineTo(W, H - 26.5);
    ctx.stroke();

    // Crosshair Overlay
    if (pointerPos && pointerPos.x >= 0 && pointerPos.x <= plotW) {
      const cx =
        hoverIndex !== null ? toX(hoverIndex) : Math.round(pointerPos.x) + 0.5;
      const cy = Math.round(pointerPos.y) + 0.5;

      ctx.save();
      ctx.strokeStyle = palette.crosshair;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, mainTop);
      ctx.lineTo(cx, H - 26);
      if (cy >= mainTop && cy <= mainBottom) {
        ctx.moveTo(0, cy);
        ctx.lineTo(plotW, cy);
      }
      ctx.stroke();
      ctx.restore();

      // Crosshair Price Pill on Right Axis
      if (cy >= mainTop && cy <= mainBottom) {
        const hoverPrice = yToPrice(cy);
        ctx.fillStyle = palette.crosshairLabelBg;
        ctx.fillRect(plotW + 1, cy - 10, rightAxisW - 2, 20);
        ctx.fillStyle = palette.crosshairLabelText;
        ctx.font = 'bold 10.5px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(formatPriceExact(pair, hoverPrice), plotW + 6, cy);
      }

      // Crosshair Time Pill on Bottom Axis
      if (hoverIndex !== null && seriesCandles[hoverIndex]) {
        const tLabel = formatFullTimestamp(seriesCandles[hoverIndex].timeMs);
        const boxW = 118;
        const bx = Math.max(2, Math.min(plotW - boxW - 2, cx - boxW / 2));
        ctx.fillStyle = palette.crosshairLabelBg;
        ctx.fillRect(bx, H - 24, boxW, 20);
        ctx.fillStyle = palette.crosshairLabelText;
        ctx.font = '10px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tLabel, bx + boxW / 2, H - 14);
      }
    }
  }, [
    activeColor,
    activeTool,
    chartStyle,
    drawings,
    hoverAnchor,
    hoverIndex,
    indicatorData,
    indicators,
    isDarkTheme,
    layoutGeometry,
    livePrice,
    nowMs,
    pair,
    pendingPoint,
    pointerPos,
    priceBounds,
    priceToY,
    rulerEnd,
    rulerStart,
    selectedDrawingId,
    seriesCandles,
    sliceWindow,
    timeToX,
    timeframe,
    toX,
    yToPrice,
  ]);

  // Mouse handlers on canvas
  const handleCanvasMouseDown = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (x > layoutGeometry.plotW) return;

    if (activeTool === 'crosshair') {
      // Check if clicking an existing drawing to select it
      let hitId: string | null = null;
      for (let i = drawings.length - 1; i >= 0; i -= 1) {
        const d = drawings[i];
        const x1 = timeToX(d.p1.timeMs);
        const y1 = priceToY(d.p1.price);
        const x2 = timeToX(d.p2.timeMs);
        const y2 = priceToY(d.p2.price);
        if (d.tool === 'horizontal') {
          if (Math.abs(y - y1) <= 7) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'zone') {
          const minX = Math.min(x1, x2);
          const maxX = Math.max(x1, x2);
          const minY = Math.min(y1, y2);
          const maxY = Math.max(y1, y2);
          if (x >= minX - 4 && x <= maxX + 4 && y >= minY - 4 && y <= maxY + 4) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'trendline' || d.tool === 'ray') {
          const endX = d.tool === 'ray' ? layoutGeometry.plotW : x2;
          const endY =
            d.tool === 'ray' && Math.abs(x2 - x1) > 0.5
              ? y1 + ((y2 - y1) * (layoutGeometry.plotW - x1)) / (x2 - x1)
              : y2;
          if (distancePointToSegment(x, y, x1, y1, endX, endY) <= 8) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'fibonacci') {
          if (
            distancePointToSegment(x, y, x1, y1, x2, y2) <= 10 ||
            Math.abs(y - y1) <= 6 ||
            Math.abs(y - y2) <= 6
          ) {
            hitId = d.id;
            break;
          }
        }
      }
      setSelectedDrawingId(hitId);

      // Start pan drag
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startOffset: rightOffset,
        moved: false,
      };
      return;
    }

    const anchor = resolveAnchorFromPointer(x, y);
    if (!anchor) return;

    if (activeTool === 'horizontal') {
      const newObj: ChartDrawingObject = {
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: 'horizontal',
        color: activeColor,
        p1: anchor,
        p2: anchor,
        createdAtMs: Date.now(),
      };
      setDrawings((prev) => [...prev, newObj]);
      setSelectedDrawingId(newObj.id);
      setActiveTool('crosshair');
      return;
    }

    if (activeTool === 'ruler') {
      if (!rulerStart || rulerEnd) {
        setRulerStart(anchor);
        setRulerEnd(null);
      } else {
        setRulerEnd(anchor);
      }
      return;
    }

    if (!pendingPoint) {
      setPendingPoint(anchor);
    } else {
      const newObj: ChartDrawingObject = {
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: activeTool,
        color: activeColor,
        p1: pendingPoint,
        p2: anchor,
        createdAtMs: Date.now(),
      };
      setDrawings((prev) => [...prev, newObj]);
      setSelectedDrawingId(newObj.id);
      setPendingPoint(null);
      setActiveTool('crosshair');
    }
  };

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setPointerPos({x, y});

    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.startX;
      if (Math.abs(dx) > 3) panDragRef.current.moved = true;
      const stepW =
        layoutGeometry.plotW / Math.max(1, sliceWindow.visibleCount);
      const deltaBars = Math.round(dx / Math.max(2, stepW));
      const maxOffset = Math.max(
        0,
        seriesCandles.length - Math.min(seriesCandles.length, visibleBars)
      );
      setRightOffset(
        Math.max(0, Math.min(maxOffset, panDragRef.current.startOffset + deltaBars))
      );
      return;
    }

    if (x <= layoutGeometry.plotW) {
      const idx = xToBarIndex(x);
      setHoverIndex(idx);
      setHoverAnchor(resolveAnchorFromPointer(x, y));
    } else {
      setHoverIndex(null);
      setHoverAnchor(null);
    }
  };

  const handleCanvasMouseUp = () => {
    panDragRef.current.active = false;
  };

  const handleCanvasDoubleClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (!onSelectPriceForLimit) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (
      x <= layoutGeometry.plotW &&
      y >= layoutGeometry.mainTop &&
      y <= layoutGeometry.mainBottom
    ) {
      const p = yToPrice(y);
      if (p > 0) {
        onSelectPriceForLimit(p);
      }
    }
  };

  const handleCanvasWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 8 : -8;
    setVisibleBars((prev) =>
      Math.max(18, Math.min(Math.max(30, seriesCandles.length), prev + delta))
    );
  };

  const handleCanvasTouchStart = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchGestureRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        axisLock: 'none',
        startOffset: rightOffset,
        startPinchDist: Math.max(1, Math.hypot(dx, dy)),
        startVisibleBars: visibleBars,
      };
      return;
    }
    if (e.touches.length === 1 && activeTool === 'crosshair') {
      touchGestureRef.current = {
        mode: 'pan',
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        axisLock: 'none',
        startOffset: rightOffset,
        startPinchDist: 0,
        startVisibleBars: visibleBars,
      };
    }
  };

  const handleCanvasTouchMove = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    const gesture = touchGestureRef.current;
    if (gesture.mode === 'pinch' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDist = Math.max(1, Math.hypot(dx, dy));
      const scale = gesture.startPinchDist / currentDist;
      const maxBars = Math.max(30, seriesCandles.length);
      const nextBars = Math.round(gesture.startVisibleBars * scale);
      setVisibleBars(Math.max(18, Math.min(maxBars, nextBars)));
      return;
    }
    if (gesture.mode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - gesture.startX;
      const dy = e.touches[0].clientY - gesture.startY;
      if (gesture.axisLock === 'none') {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        gesture.axisLock =
          Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
      }
      if (gesture.axisLock !== 'horizontal') return;

      const stepW =
        layoutGeometry.plotW / Math.max(1, sliceWindow.visibleCount);
      const deltaBars = Math.round(dx / Math.max(2, stepW));
      const maxOffset = Math.max(
        0,
        seriesCandles.length - Math.min(seriesCandles.length, visibleBars)
      );
      setRightOffset(
        Math.max(0, Math.min(maxOffset, gesture.startOffset + deltaBars))
      );
    }
  };

  const handleCanvasTouchEnd = () => {
    touchGestureRef.current.mode = 'none';
    touchGestureRef.current.axisLock = 'none';
  };

  const activeIdx =
    hoverIndex !== null && seriesCandles[hoverIndex]
      ? hoverIndex
      : seriesCandles.length - 1;
  const activeCandle = seriesCandles[activeIdx] ?? null;
  const candleChangePct =
    activeCandle && activeCandle.open > 0
      ? ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100
      : 0;
  const candleAmplitudePct =
    activeCandle && activeCandle.low > 0
      ? ((activeCandle.high - activeCandle.low) / activeCandle.low) * 100
      : 0;

  const isMoreTimeframeActive = MORE_TIMEFRAMES.includes(timeframe);

  const toggleIndicator = (key: keyof IndicatorSettings) => {
    setIndicators((prev) => ({...prev, [key]: !prev[key]}));
  };

  const drawingTools: Array<{
    id: ChartDrawingTool;
    label: string;
    icon: typeof Crosshair;
  }> = [
    {id: 'crosshair', label: 'Crosshair / Geser Chart', icon: Crosshair},
    {id: 'trendline', label: 'Garis Tren (2 Titik)', icon: TrendingUp},
    {id: 'ray', label: 'Sinar Proyeksi (Ray)', icon: ArrowUpRight},
    {id: 'horizontal', label: 'Garis Support / Resistance', icon: Minus},
    {
      id: 'fibonacci',
      label: 'Fibonacci Retracement',
      icon: SlidersHorizontal,
    },
    {id: 'zone', label: 'Kotak Zona Supply/Demand', icon: Square},
    {id: 'ruler', label: 'Pengukur % Perubahan', icon: Ruler},
  ];

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-2 sm:inset-3 z-50 flex flex-col rounded-2xl border border-slate-300 bg-white shadow-2xl dark:border-[#2B3139] dark:bg-[#0B0E11]'
          : 'flex h-full flex-col rounded-2xl border border-slate-200/85 bg-white dark:border-[#1E293B] dark:bg-[#0B0E11]'
      }
    >
      {/* Top Binance Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2.5 dark:border-[#2B3139]">
        {/* Timeframes */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 hidden text-[11px] font-medium text-slate-400 dark:text-[#848E9C] sm:inline">
            Time
          </span>
          {QUICK_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => {
                onChangeTimeframe(tf);
                setShowMoreTf(false);
              }}
              className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                timeframe === tf
                  ? 'bg-amber-500/15 text-amber-700 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#848E9C] dark:hover:bg-[#1E2329] dark:hover:text-[#EAECEF]'
              }`}
            >
              {tf}
            </button>
          ))}

          {/* More Timeframes Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMoreTf((v) => !v);
                setShowIndicatorsMenu(false);
              }}
              className={`inline-flex items-center gap-0.5 rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isMoreTimeframeActive
                  ? 'bg-amber-500/15 text-amber-700 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-[#848E9C] dark:hover:bg-[#1E2329] dark:hover:text-[#EAECEF]'
              }`}
            >
              <span>{isMoreTimeframeActive ? timeframe : 'Lainnya'}</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {showMoreTf && (
              <div className="absolute top-full left-0 z-30 mt-1 grid w-44 grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-[#2B3139] dark:bg-[#1E2329]">
                {MORE_TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      onChangeTimeframe(tf);
                      setShowMoreTf(false);
                    }}
                    className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                      timeframe === tf
                        ? 'bg-amber-500/15 text-amber-700 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-[#EAECEF] dark:hover:bg-[#2B3139]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-[#2B3139]" />

          {/* Chart Style Switcher */}
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-[#1E2329]">
            {(
              [
                {id: 'candles', label: 'Candle'},
                {id: 'hollow', label: 'Hollow'},
                {id: 'heikin', label: 'HA'},
                {id: 'line', label: 'Line'},
              ] as const
            ).map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => setChartStyle(style.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  chartStyle === style.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2B3139] dark:text-[#F0B90B]'
                    : 'text-slate-500 hover:text-slate-800 dark:text-[#848E9C] dark:hover:text-[#EAECEF]'
                }`}
              >
                {style.label}
              </button>
            ))}
          </div>

          {/* Indicators Popover Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowIndicatorsMenu((v) => !v);
                setShowMoreTf(false);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#EAECEF] dark:hover:bg-[#2B3139] whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5 text-amber-600 dark:text-[#F0B90B]" />
              <span>Indikator</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {showIndicatorsMenu && (
              <div className="absolute top-full right-0 sm:left-0 sm:right-auto z-30 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-[#2B3139] dark:bg-[#1E2329]">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-[#2B3139]">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#EAECEF]">
                    Indikator Teknikal
                  </span>
                  <button
                    type="button"
                    onClick={() => setIndicators(DEFAULT_INDICATORS)}
                    className="text-[10.5px] font-semibold text-amber-600 hover:underline dark:text-[#F0B90B]"
                  >
                    Reset Default
                  </button>
                </div>

                <p className="mt-2.5 text-[10px] font-semibold text-slate-400 dark:text-[#848E9C]">
                  Grafik Utama
                </p>
                <div className="mt-1 space-y-1">
                  {(
                    [
                      {
                        key: 'ma',
                        label: 'MA (7, 25, 99)',
                        desc: 'Moving Average',
                      },
                      {
                        key: 'ema',
                        label: 'EMA (7, 25, 99)',
                        desc: 'Exponential MA',
                      },
                      {
                        key: 'boll',
                        label: 'BOLL (20, 2)',
                        desc: 'Bollinger Bands',
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleIndicator(item.key)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#2B3139]"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-800 dark:text-[#EAECEF]">
                          {item.label}
                        </span>
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          {item.desc}
                        </span>
                      </div>
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center text-[10px] font-bold ${
                          indicators[item.key]
                            ? 'border-amber-500 bg-amber-500 text-slate-950 dark:border-[#F0B90B] dark:bg-[#F0B90B]'
                            : 'border-slate-300 dark:border-[#474D57]'
                        }`}
                      >
                        {indicators[item.key] ? '✓' : ''}
                      </span>
                    </button>
                  ))}
                </div>

                <p className="mt-2.5 text-[10px] font-semibold text-slate-400 dark:text-[#848E9C]">
                  Sub-Panel Oscillator
                </p>
                <div className="mt-1 space-y-1">
                  {(
                    [
                      {key: 'vol', label: 'VOL', desc: 'Volume & MAVOL'},
                      {key: 'macd', label: 'MACD', desc: '(12, 26, 9)'},
                      {key: 'rsi', label: 'RSI', desc: '(6, 12, 14)'},
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleIndicator(item.key)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#2B3139]"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-800 dark:text-[#EAECEF]">
                          {item.label}
                        </span>
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          {item.desc}
                        </span>
                      </div>
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center text-[10px] font-bold ${
                          indicators[item.key]
                            ? 'border-amber-500 bg-amber-500 text-slate-950 dark:border-[#F0B90B] dark:bg-[#F0B90B]'
                            : 'border-slate-300 dark:border-[#474D57]'
                        }`}
                      >
                        {indicators[item.key] ? '✓' : ''}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMobileTools((v) => !v)}
            aria-pressed={showMobileTools}
            className={`sm:hidden inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              showMobileTools || activeTool !== 'crosshair'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:border-[#F0B90B]/50 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#848E9C]'
            }`}
          >
            <TrendingUp className="h-3 w-3" />
            <span>Alat</span>
          </button>
          {selectedDrawingId && (
            <button
              type="button"
              onClick={() => {
                setDrawings((prev) =>
                  prev.filter((d) => d.id !== selectedDrawingId)
                );
                setSelectedDrawingId(null);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400 whitespace-nowrap"
            >
              <Trash2 className="h-3 w-3" />
              <span>Hapus Garis</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setVisibleBars(72);
              setRightOffset(0);
            }}
            title="Reset Zoom & Geser ke Candle Terbaru"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-[#2B3139] dark:bg-[#1E2329] dark:text-[#848E9C] dark:hover:text-[#EAECEF] whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Auto</span>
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

      {/* Binance OHLCV + MA/EMA/BOLL Readout Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-200/60 bg-slate-50/70 px-3.5 py-1.5 font-mono text-[11px] dark:border-[#1E2329] dark:bg-[#12161C] tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {activeCandle ? (
            <>
              <span className="text-slate-500 dark:text-[#848E9C]">
                {formatFullTimestamp(activeCandle.timeMs)}
              </span>
              <span>
                <span className="text-slate-400 dark:text-[#848E9C]">O:</span>
                <span
                  className={
                    candleChangePct >= 0
                      ? 'font-semibold text-emerald-600 dark:text-[#0ECB81]'
                      : 'font-semibold text-rose-600 dark:text-[#F6465D]'
                  }
                >
                  {formatPriceExact(pair, activeCandle.open)}
                </span>
              </span>
              <span>
                <span className="text-slate-400 dark:text-[#848E9C]">H:</span>
                <span
                  className={
                    candleChangePct >= 0
                      ? 'font-semibold text-emerald-600 dark:text-[#0ECB81]'
                      : 'font-semibold text-rose-600 dark:text-[#F6465D]'
                  }
                >
                  {formatPriceExact(pair, activeCandle.high)}
                </span>
              </span>
              <span>
                <span className="text-slate-400 dark:text-[#848E9C]">L:</span>
                <span
                  className={
                    candleChangePct >= 0
                      ? 'font-semibold text-emerald-600 dark:text-[#0ECB81]'
                      : 'font-semibold text-rose-600 dark:text-[#F6465D]'
                  }
                >
                  {formatPriceExact(pair, activeCandle.low)}
                </span>
              </span>
              <span>
                <span className="text-slate-400 dark:text-[#848E9C]">C:</span>
                <span
                  className={
                    candleChangePct >= 0
                      ? 'font-semibold text-emerald-600 dark:text-[#0ECB81]'
                      : 'font-semibold text-rose-600 dark:text-[#F6465D]'
                  }
                >
                  {formatPriceExact(pair, activeCandle.close)}
                </span>
              </span>
              <span
                className={
                  candleChangePct >= 0
                    ? 'text-emerald-600 dark:text-[#0ECB81]'
                    : 'text-rose-600 dark:text-[#F6465D]'
                }
              >
                {candleChangePct >= 0 ? '+' : ''}
                {candleChangePct.toFixed(2)}%
              </span>
              <span className="hidden text-slate-400 dark:text-[#848E9C] sm:inline">
                Amp:{candleAmplitudePct.toFixed(2)}%
              </span>
            </>
          ) : (
            <span className="text-slate-400">Menunggu data candlestick...</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px]">
          {indicators.ma && activeIdx >= 0 && (
            <>
              <span className="text-[#B8860B] dark:text-[#F0B90B]">
                MA(7):
                {indicatorData.ma7[activeIdx] !== null
                  ? formatPriceExact(pair, indicatorData.ma7[activeIdx] as number)
                  : '--'}
              </span>
              <span className="text-fuchsia-600 dark:text-[#E040FB]">
                MA(25):
                {indicatorData.ma25[activeIdx] !== null
                  ? formatPriceExact(
                      pair,
                      indicatorData.ma25[activeIdx] as number
                    )
                  : '--'}
              </span>
              <span className="text-sky-600 dark:text-[#29B6F6]">
                MA(99):
                {indicatorData.ma99[activeIdx] !== null
                  ? formatPriceExact(
                      pair,
                      indicatorData.ma99[activeIdx] as number
                    )
                  : '--'}
              </span>
            </>
          )}
          {indicators.ema && activeIdx >= 0 && (
            <>
              <span className="text-orange-500">
                EMA(7):
                {indicatorData.ema7[activeIdx] !== null
                  ? formatPriceExact(
                      pair,
                      indicatorData.ema7[activeIdx] as number
                    )
                  : '--'}
              </span>
              <span className="text-pink-500">
                EMA(25):
                {indicatorData.ema25[activeIdx] !== null
                  ? formatPriceExact(
                      pair,
                      indicatorData.ema25[activeIdx] as number
                    )
                  : '--'}
              </span>
            </>
          )}
          {indicators.boll && activeIdx >= 0 && (
            <span className="text-cyan-600 dark:text-[#22D3EE]">
              BOLL(20,2) UP:
              {indicatorData.boll.upper[activeIdx] !== null
                ? formatPriceExact(
                    pair,
                    indicatorData.boll.upper[activeIdx] as number
                  )
                : '--'}
            </span>
          )}
        </div>
      </div>

      {/* Active Drawing Prompt Strip (only shown when actively drawing) */}
      {(activeTool !== 'crosshair' || (pair === 'BTC/USDT' && wsConnected)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/50 bg-slate-50/40 px-3.5 py-1 text-[11px] dark:border-[#1E2329] dark:bg-[#0E131A]">
          <div className="flex items-center gap-2 text-slate-600 dark:text-[#B7BDC6]">
            {activeTool !== 'crosshair' ? (
              <span>
                Mode Analisa:{' '}
                <strong className="text-amber-700 dark:text-[#F0B90B]">
                  {drawingTools.find((t) => t.id === activeTool)?.label}
                </strong>{' '}
                ·{' '}
                {activeTool === 'horizontal'
                  ? 'Klik 1x pada level harga untuk pasang garis Support/Resistance'
                  : pendingPoint || rulerStart
                    ? 'Klik titik ke-2 untuk menyelesaikan garis (Esc untuk batal)'
                    : 'Klik titik awal pada grafik'}
              </span>
            ) : (
              <span>
                {pair === 'BTC/USDT'
                  ? 'Stream Candlestick Live Binance · Scroll untuk Zoom, Tarik untuk Geser, Klik 2x harga untuk Limit Order'
                  : 'Grafik Internal BOSSX/USDT · Scroll Zoom & Analisa Garis aktif'}
              </span>
            )}
          </div>
          {drawings.length > 0 && (
            <span className="font-mono text-[10.5px] text-slate-500 dark:text-[#848E9C]">
              {drawings.length} garis tersimpan
            </span>
          )}
        </div>
      )}

      {/* Main Canvas Area + Left Drawing Tools */}
      <div className="flex flex-1 min-h-0">
        {/* Left Vertical Drawing Sidebar (toggleable on mobile) */}
        <aside
          aria-label="Alat Analisa Garis Grafik"
          className={`${
            showMobileTools || activeTool !== 'crosshair' ? 'flex' : 'hidden sm:flex'
          } w-11 shrink-0 flex-col items-center justify-between border-r border-slate-200/80 bg-slate-50/70 py-2 dark:border-[#2B3139] dark:bg-[#0E131A]`}
        >
          <div className="flex flex-col items-center gap-1">
            {drawingTools.map((tool) => {
              const Icon = tool.icon;
              const isActive = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.label}
                  onClick={() => {
                    setActiveTool(tool.id);
                    setPendingPoint(null);
                    setRulerStart(null);
                    setRulerEnd(null);
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                    isActive
                      ? 'bg-amber-500/20 text-amber-700 dark:bg-[#F0B90B]/20 dark:text-[#F0B90B]'
                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-[#848E9C] dark:hover:bg-[#1E2329] dark:hover:text-[#EAECEF]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1 border-t border-slate-200/80 pt-2 dark:border-[#2B3139]">
            {/* Magnet Snap Toggle */}
            <button
              type="button"
              title={
                magnetEnabled
                  ? 'Magnet OHLC Aktif (Snap ke High/Low)'
                  : 'Magnet OHLC Nonaktif'
              }
              onClick={() => setMagnetEnabled((m) => !m)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                magnetEnabled
                  ? 'bg-cyan-500/15 text-cyan-700 dark:bg-[#22D3EE]/15 dark:text-[#22D3EE]'
                  : 'text-slate-400 hover:bg-slate-200/70 dark:text-[#848E9C] dark:hover:bg-[#1E2329]'
              }`}
            >
              <Magnet className="h-4 w-4" />
            </button>

            {/* Color Picker */}
            <div className="relative">
              <button
                type="button"
                title="Pilih Warna Garis"
                onClick={() => setShowColorMenu((v) => !v)}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#1E2329]"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/40"
                  style={{backgroundColor: activeColor}}
                />
              </button>

              {showColorMenu && (
                <div className="absolute bottom-0 left-full z-30 ml-1.5 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-[#2B3139] dark:bg-[#1E2329]">
                  {DRAWING_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        setActiveColor(c.hex);
                        setShowColorMenu(false);
                      }}
                      className={`h-5 w-5 rounded-full border-2 transition-transform hover:scale-110 ${
                        activeColor === c.hex
                          ? 'border-slate-900 dark:border-white'
                          : 'border-transparent'
                      }`}
                      style={{backgroundColor: c.hex}}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Undo Last Drawing */}
            <button
              type="button"
              title="Undo Garis Terakhir"
              disabled={drawings.length === 0}
              onClick={() => {
                setDrawings((prev) => prev.slice(0, -1));
                setSelectedDrawingId(null);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-35 dark:text-[#848E9C] dark:hover:bg-[#1E2329] dark:hover:text-[#EAECEF]"
            >
              <Undo2 className="h-4 w-4" />
            </button>

            {/* Clear All Drawings */}
            <button
              type="button"
              title="Hapus Semua Garis Analisa"
              disabled={drawings.length === 0}
              onClick={() => {
                setDrawings([]);
                setPendingPoint(null);
                setRulerStart(null);
                setRulerEnd(null);
                setSelectedDrawingId(null);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/15 disabled:opacity-35"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </aside>

        {/* Interactive Chart Viewport */}
        <div
          ref={containerRef}
          className={`relative flex-1 overflow-hidden ${
            isExpanded
              ? 'min-h-[340px] sm:min-h-[460px]'
              : 'h-[340px] sm:h-[470px] lg:h-[510px]'
          }`}
        >
          {seriesCandles.length > 0 ? (
            <canvas
              ref={canvasRef}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={() => {
                panDragRef.current.active = false;
                setPointerPos(null);
                setHoverIndex(null);
              }}
              onTouchStart={handleCanvasTouchStart}
              onTouchMove={handleCanvasTouchMove}
              onTouchEnd={handleCanvasTouchEnd}
              onDoubleClick={handleCanvasDoubleClick}
              onWheel={handleCanvasWheel}
              className={`block h-full w-full select-none ${
                activeTool === 'crosshair'
                  ? 'touch-pan-y cursor-crosshair'
                  : 'touch-none cursor-cell'
              }`}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-[#848E9C]">
              {isLoading ? (
                <>
                  <CandlestickChart className="h-6 w-6 animate-spin text-amber-500 dark:text-[#F0B90B]" />
                  <span>Memuat candlestick & orderbook Binance...</span>
                </>
              ) : (
                <>
                  <BarChart2 className="h-6 w-6 text-slate-400" />
                  <span>Data candlestick sedang disiapkan...</span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
