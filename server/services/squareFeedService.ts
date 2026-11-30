import crypto from 'crypto';
import {fetchJsonWithTimeout, fetchTextWithTimeout} from './httpClient.ts';

export type SquareAssetSymbol = 'BOSSX' | 'BTC' | 'ETH' | 'BNB' | 'SOL' | 'TRX';

export interface SquareFeedItemPayload {
  id: string;
  source: 'binance_official' | 'cointelegraph';
  sourceLabel: string;
  category:
    | 'New Listing'
    | 'Binance News'
    | 'Activities'
    | 'Delisting'
    | 'Maintenance'
    | 'Global Crypto';
  title: string;
  summary: string;
  url: string;
  publishedAtMs: number;
  assets: SquareAssetSymbol[];
}

export interface SquareFeedCache {
  updatedAtMs: number;
  sources: {
    binanceCount: number;
    cryptoNewsCount: number;
  };
  items: SquareFeedItemPayload[];
}

let squareFeedCache: SquareFeedCache | null = null;
let inFlightFeedPromise: Promise<SquareFeedCache> | null = null;
const SQUARE_CACHE_TTL_MS = 45_000;

function sanitizeExternalHttpUrl(rawUrl: string, fallback: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return fallback;
}

function safeCodePoint(code: number): string {
  if (
    !Number.isInteger(code) ||
    code < 0x20 ||
    code > 0x10ffff ||
    (code >= 0xd800 && code <= 0xdfff)
  ) {
    return '';
  }
  return String.fromCodePoint(code);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      safeCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, code) =>
      safeCodePoint(Number.parseInt(code, 10))
    );
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAssetTags(text: string): SquareAssetSymbol[] {
  const lower = text.toLowerCase();
  const found: SquareAssetSymbol[] = [];
  if (/\b(btc|bitcoin)\b/i.test(lower)) found.push('BTC');
  if (/\b(eth|ethereum)\b/i.test(lower)) found.push('ETH');
  if (/\b(bnb|binance coin)\b/i.test(lower)) found.push('BNB');
  if (/\b(sol|solana)\b/i.test(lower)) found.push('SOL');
  if (/\b(trx|tron)\b/i.test(lower)) found.push('TRX');
  if (/\bbossx\b/i.test(lower)) found.push('BOSSX');
  return found.slice(0, 3);
}

async function fetchBinanceCmsArticles(): Promise<SquareFeedItemPayload[]> {
  const raw = (await fetchJsonWithTimeout(
    'https://www.binance.com/bapi/apex/v1/public/apex/cms/article/list/query?type=1&pageNo=1&pageSize=10',
    7000,
    {
      clienttype: 'web',
      lang: 'en',
    }
  )) as {
    data?: {
      catalogs?: Array<{
        catalogId?: number;
        catalogName?: string;
        articles?: Array<{
          id?: number;
          code?: string;
          title?: string;
          releaseDate?: number;
        }>;
      }>;
    };
  };

  const catalogCategoryMap: Record<number, SquareFeedItemPayload['category']> = {
    48: 'New Listing',
    49: 'Binance News',
    93: 'Activities',
    128: 'Activities',
    161: 'Delisting',
    157: 'Maintenance',
  };

  const catalogs = Array.isArray(raw?.data?.catalogs) ? raw.data.catalogs : [];
  const items: SquareFeedItemPayload[] = [];

  for (const cat of catalogs) {
    const catId = Number(cat.catalogId ?? 0);
    const category = catalogCategoryMap[catId];
    if (!category) continue;

    const articles = Array.isArray(cat.articles) ? cat.articles : [];
    for (const art of articles) {
      const title = typeof art.title === 'string' ? art.title.trim() : '';
      const code = typeof art.code === 'string' ? art.code.trim() : '';
      if (!title || !code) continue;

      const publishedAtMs =
        typeof art.releaseDate === 'number' && Number.isFinite(art.releaseDate)
          ? art.releaseDate
          : Date.now();

      items.push({
        id: `binance-${art.id ?? code}`,
        source: 'binance_official',
        sourceLabel: 'Binance Official',
        category,
        title,
        summary: `Pengumuman resmi kategori ${cat.catalogName ?? category} langsung dari portal berita Binance.`,
        url: `https://www.binance.com/en/support/announcement/detail/${encodeURIComponent(code)}`,
        publishedAtMs,
        assets: extractAssetTags(title),
      });
    }
  }

  return items;
}

async function fetchCointelegraphRss(): Promise<SquareFeedItemPayload[]> {
  const xml = await fetchTextWithTimeout('https://cointelegraph.com/rss');
  const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];
  const items: SquareFeedItemPayload[] = [];

  for (const block of itemMatches.slice(0, 18)) {
    const extractTag = (tag: string): string => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? m[1] : '';
    };

    const title = stripHtmlTags(extractTag('title'));
    const rawLink = decodeHtmlEntities(extractTag('link')).trim();
    const guid = stripHtmlTags(extractTag('guid'));
    const pubDateStr = stripHtmlTags(extractTag('pubDate'));
    const creator = stripHtmlTags(extractTag('dc:creator'));
    const desc = stripHtmlTags(extractTag('description'));

    if (!title) continue;
    const url = sanitizeExternalHttpUrl(
      rawLink,
      sanitizeExternalHttpUrl(guid, 'https://cointelegraph.com')
    );
    const parsedTime = Date.parse(pubDateStr);
    const publishedAtMs = Number.isFinite(parsedTime) ? parsedTime : Date.now();

    const summary =
      desc.length > 220 ? `${desc.slice(0, 217).trimEnd()}...` : desc;

    const urlHash = crypto
      .createHash('sha256')
      .update(url)
      .digest('hex')
      .slice(0, 16);

    items.push({
      id: `ct-${urlHash}`,
      source: 'cointelegraph',
      sourceLabel: creator || 'Cointelegraph',
      category: 'Global Crypto',
      title,
      summary: summary || 'Berita pasar kripto global terkini.',
      url,
      publishedAtMs,
      assets: extractAssetTags(`${title} ${summary}`),
    });
  }

  return items;
}

export async function fetchLiveSquareFeed(
  forceRefresh = false
): Promise<SquareFeedCache> {
  const now = Date.now();
  if (
    !forceRefresh &&
    squareFeedCache &&
    now - squareFeedCache.updatedAtMs < SQUARE_CACHE_TTL_MS
  ) {
    return squareFeedCache;
  }

  if (!forceRefresh && inFlightFeedPromise) {
    return inFlightFeedPromise;
  }

  const work = (async () => {
    const fetchNow = Date.now();
    const [binanceRes, ctRes] = await Promise.allSettled([
      fetchBinanceCmsArticles(),
      fetchCointelegraphRss(),
    ]);

    const binanceItems = binanceRes.status === 'fulfilled' ? binanceRes.value : [];
    const ctItems = ctRes.status === 'fulfilled' ? ctRes.value : [];

    if (binanceItems.length === 0 && ctItems.length === 0 && squareFeedCache) {
      return squareFeedCache;
    }

    const seenIds = new Set<string>();
    const merged = [...binanceItems, ...ctItems]
      .filter((item) => {
        if (seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        return true;
      })
      .sort((a, b) => b.publishedAtMs - a.publishedAtMs)
      .slice(0, 60);

    squareFeedCache = {
      updatedAtMs: fetchNow,
      sources: {
        binanceCount: binanceItems.length,
        cryptoNewsCount: ctItems.length,
      },
      items: merged,
    };

    return squareFeedCache;
  })().finally(() => {
    if (inFlightFeedPromise === work) {
      inFlightFeedPromise = null;
    }
  });

  inFlightFeedPromise = work;
  return work;
}
