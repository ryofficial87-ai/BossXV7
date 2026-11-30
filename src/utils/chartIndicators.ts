import type {
  InternalMarketPair,
  MarketCandlePoint,
  MarketChartTimeframe,
} from '../types/masternode';

export interface IndicatorSettings {
  ma: boolean;
  ema: boolean;
  boll: boolean;
  vol: boolean;
  macd: boolean;
  rsi: boolean;
}

export const DEFAULT_INDICATORS: IndicatorSettings = {
  ma: true,
  ema: false,
  boll: false,
  vol: true,
  macd: true,
  rsi: false,
};

export const QUICK_TIMEFRAMES: MarketChartTimeframe[] = [
  '1m',
  '5m',
  '15m',
  '1h',
  '4h',
  '1d',
];

export const MORE_TIMEFRAMES: MarketChartTimeframe[] = [
  '3m',
  '30m',
  '2h',
  '6h',
  '12h',
  '3d',
  '1w',
];

export const DRAWING_COLORS = [
  {label: 'Binance Gold', hex: '#F0B90B'},
  {label: 'Cyan Neon', hex: '#22D3EE'},
  {label: 'Bullish Green', hex: '#0ECB81'},
  {label: 'Bearish Red', hex: '#F6465D'},
  {label: 'Violet', hex: '#A855F7'},
];

export const FIB_LEVELS = [
  {ratio: 0, label: '0'},
  {ratio: 0.236, label: '0.236'},
  {ratio: 0.382, label: '0.382'},
  {ratio: 0.5, label: '0.5'},
  {ratio: 0.618, label: '0.618'},
  {ratio: 0.786, label: '0.786'},
  {ratio: 1, label: '1'},
];

export function getTimeframeDurationMs(tf: MarketChartTimeframe): number {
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

export function formatPriceExact(pair: InternalMarketPair, value: number): string {
  if (!Number.isFinite(value)) return '--';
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

export function formatAxisTime(ms: number, tf: MarketChartTimeframe): string {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  if (tf === '1d' || tf === '3d' || tf === '1w') {
    return `${dd}/${mm}`;
  }
  if (tf === '4h' || tf === '6h' || tf === '12h') {
    return `${dd}/${mm} ${hh}:${min}`;
  }
  return `${hh}:${min}`;
}

export function formatFullTimestamp(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol)) return '0';
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

export function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      out[i] = sum / period;
    }
  }
  return out;
}

export function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i += 1) {
    seed += values[i];
  }
  let ema = seed / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function computeBollinger(
  values: number[],
  period = 20,
  mult = 2
): {
  upper: Array<number | null>;
  middle: Array<number | null>;
  lower: Array<number | null>;
} {
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const middle: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      sum += values[j];
    }
    const mean = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const diff = values[j] - mean;
      variance += diff * diff;
    }
    const stdDev = Math.sqrt(variance / period);
    middle[i] = mean;
    upper[i] = mean + mult * stdDev;
    lower[i] = mean - mult * stdDev;
  }

  return {upper, middle, lower};
}

export function computeRSI(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function computeMACD(values: number[]): {
  dif: Array<number | null>;
  dea: Array<number | null>;
  hist: Array<number | null>;
} {
  const ema12 = computeEMA(values, 12);
  const ema26 = computeEMA(values, 26);
  const dif: Array<number | null> = new Array(values.length).fill(null);
  const validDifValues: number[] = [];
  const validDifIndices: number[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const e12 = ema12[i];
    const e26 = ema26[i];
    if (e12 !== null && e26 !== null) {
      const val = e12 - e26;
      dif[i] = val;
      validDifValues.push(val);
      validDifIndices.push(i);
    }
  }

  const deaRaw = computeEMA(validDifValues, 9);
  const dea: Array<number | null> = new Array(values.length).fill(null);
  const hist: Array<number | null> = new Array(values.length).fill(null);

  for (let k = 0; k < validDifIndices.length; k += 1) {
    const idx = validDifIndices[k];
    const d = deaRaw[k];
    const df = dif[idx];
    if (d !== null && df !== null) {
      dea[idx] = d;
      hist[idx] = (df - d) * 2;
    }
  }

  return {dif, dea, hist};
}

export function computeHeikinAshi(
  candles: MarketCandlePoint[]
): MarketCandlePoint[] {
  if (candles.length === 0) return [];
  const result: MarketCandlePoint[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen =
      i === 0
        ? (c.open + c.close) / 2
        : (result[i - 1].open + result[i - 1].close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    result.push({
      timeMs: c.timeMs,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: c.volume,
    });
  }
  return result;
}

export function distancePointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
