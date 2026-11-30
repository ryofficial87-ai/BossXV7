import {
  ArrowUpRight,
  ExternalLink,
  Flame,
  Globe,
  RefreshCw,
  Search,
  Send,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import type {
  MarketTickerItem,
  SquareAssetTag,
  SquareFeedItem,
  SquarePostRecord,
  SquareSentiment,
} from '../types/masternode';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';
import {CryptoAssetLogo} from './CryptoAssetLogo';

interface BossXSquareViewProps {
  currentUid: string;
  myDisplayName: string;
  myValidatorUid: string;
  myPhotoURL: string;
  communityPosts: SquarePostRecord[];
  feedItems: SquareFeedItem[];
  feedUpdatedAtMs: number | null;
  feedLoading: boolean;
  feedRefreshing: boolean;
  feedError: string | null;
  onRefreshFeed: (forceRefresh?: boolean) => Promise<void> | void;
  onPublishPost: (input: {
    content: string;
    sentiment: SquareSentiment;
    assetTag: SquareAssetTag;
  }) => Promise<{ok: boolean; message: string}>;
  onDeletePost: (postId: string) => Promise<{ok: boolean; message: string}>;
  onNavigateToMarket: () => void;
}

type SquareTabId =
  | 'all'
  | 'binance_official'
  | 'new_listing'
  | 'global_crypto'
  | 'community';

const SQUARE_TABS: Array<{id: SquareTabId; label: string}> = [
  {id: 'all', label: 'Semua Feed'},
  {id: 'binance_official', label: 'Binance Official'},
  {id: 'new_listing', label: 'New Listing'},
  {id: 'global_crypto', label: 'Berita Kripto'},
  {id: 'community', label: 'Komunitas'},
];

const ASSET_OPTIONS: Array<{id: SquareAssetTag; label: string}> = [
  {id: 'BOSSX', label: '$BOSSX'},
  {id: 'BTC', label: '$BTC'},
  {id: 'ETH', label: '$ETH'},
  {id: 'BNB', label: '$BNB'},
  {id: 'SOL', label: '$SOL'},
  {id: 'TRX', label: '$TRX'},
  {id: 'GENERAL', label: 'Umum'},
];

const SENTIMENT_OPTIONS: Array<{id: SquareSentiment; label: string}> = [
  {id: 'bullish', label: 'Bullish'},
  {id: 'neutral', label: 'Netral'},
  {id: 'bearish', label: 'Bearish'},
];

type UnifiedFeedEntry =
  | {
      kind: 'news';
      sortMs: number;
      item: SquareFeedItem;
    }
  | {
      kind: 'post';
      sortMs: number;
      post: SquarePostRecord;
    };

function formatRelativeTime(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(timestampMs).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatClockTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatSpotPrice(price: number | null, base: string): string {
  if (price === null || !Number.isFinite(price)) return '--';
  const digits = base === 'TRX' ? 4 : price >= 100 ? 2 : 3;
  return `$${price.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function BossXSquareView({
  currentUid,
  myDisplayName,
  myValidatorUid,
  myPhotoURL,
  communityPosts,
  feedItems,
  feedUpdatedAtMs,
  feedLoading,
  feedRefreshing,
  feedError,
  onRefreshFeed,
  onPublishPost,
  onDeletePost,
  onNavigateToMarket,
}: BossXSquareViewProps) {
  const [activeTab, setActiveTab] = useState<SquareTabId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [marketTickers, setMarketTickers] = useState<MarketTickerItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [postContent, setPostContent] = useState('');
  const [postAsset, setPostAsset] = useState<SquareAssetTag>('BOSSX');
  const [postSentiment, setPostSentiment] = useState<SquareSentiment>('bullish');
  const [publishing, setPublishing] = useState(false);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [composerFeedback, setComposerFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const pulseAbortRef = useRef<AbortController | null>(null);

  const loadMarketPulse = useCallback(async () => {
    pulseAbortRef.current?.abort();
    const controller = new AbortController();
    pulseAbortRef.current = controller;
    try {
      const res = await fetch('/api/market/prices', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {tickers?: MarketTickerItem[]};
      if (!controller.signal.aborted && Array.isArray(data.tickers)) {
        setMarketTickers(data.tickers.filter((t) => t.base !== 'BOSSX'));
      }
    } catch {
      // Keep previous market tickers on transient error or abort
    }
  }, []);

  useEffect(() => {
    void loadMarketPulse();

    const priceTimer = window.setInterval(() => {
      void loadMarketPulse();
    }, 15_000);

    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);

    return () => {
      pulseAbortRef.current?.abort();
      window.clearInterval(priceTimer);
      window.clearInterval(clockTimer);
    };
  }, [loadMarketPulse]);

  const handlePublishSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = postContent.trim();
    if (!trimmed) {
      setComposerFeedback({
        type: 'error',
        text: 'Tulis analisis atau pembaruan singkat terlebih dahulu.',
      });
      return;
    }

    setPublishing(true);
    setComposerFeedback(null);
    const result = await onPublishPost({
      content: trimmed,
      sentiment: postSentiment,
      assetTag: postAsset,
    });
    setPublishing(false);

    if (result.ok) {
      setPostContent('');
      setComposerFeedback({type: 'success', text: result.message});
    } else {
      setComposerFeedback({type: 'error', text: result.message});
    }
  };

  const handleDeleteCommunityPost = async (postId: string) => {
    setDeletingPostId(postId);
    await onDeletePost(postId);
    setDeletingPostId(null);
  };

  const binanceHighlights = useMemo(
    () =>
      feedItems
        .filter((item) => item.source === 'binance_official')
        .slice(0, 4),
    [feedItems]
  );

  const filteredEntries = useMemo<UnifiedFeedEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();

    const matchingNews: UnifiedFeedEntry[] = feedItems
      .filter((item) => {
        if (activeTab === 'community') return false;
        if (activeTab === 'binance_official' && item.source !== 'binance_official') {
          return false;
        }
        if (activeTab === 'new_listing' && item.category !== 'New Listing') {
          return false;
        }
        if (activeTab === 'global_crypto' && item.source !== 'cointelegraph') {
          return false;
        }
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.sourceLabel.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.assets.some((a) => a.toLowerCase().includes(q))
        );
      })
      .map((item) => ({
        kind: 'news' as const,
        sortMs: item.publishedAtMs,
        item,
      }));

    const matchingPosts: UnifiedFeedEntry[] = communityPosts
      .filter((post) => {
        if (
          activeTab === 'binance_official' ||
          activeTab === 'new_listing' ||
          activeTab === 'global_crypto'
        ) {
          return false;
        }
        if (!q) return true;
        return (
          post.content.toLowerCase().includes(q) ||
          post.authorDisplayName.toLowerCase().includes(q) ||
          post.authorValidatorUid.toLowerCase().includes(q) ||
          post.assetTag.toLowerCase().includes(q)
        );
      })
      .map((post) => ({
        kind: 'post' as const,
        sortMs: post.createdAtMs,
        post,
      }));

    return [...matchingPosts, ...matchingNews].sort((a, b) => b.sortMs - a.sortMs);
  }, [feedItems, communityPosts, activeTab, searchQuery]);

  const myInitials = getInitials(myDisplayName);
  const safeMyPhotoURL = sanitizeHttpUrl(myPhotoURL);

  return (
    <div className="bossx-page-enter mx-auto max-w-[1360px] space-y-6">
      {/* Header & Filter Bar */}
      <section className="bossx-surface-gold rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]">
                <Globe className="h-4 w-4" strokeWidth={2} />
              </span>
              <div>
                <h1 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8F9FB] sm:text-xl">
                  BossX News
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Berita resmi Binance, update pasar kripto otomatis, dan diskusi komunitas validator BossX.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-0 w-full sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari berita, BTC, listing..."
                aria-label="Cari feed BossX News"
                className="h-10 w-full rounded-xl border border-slate-200/90 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#131F38]"
              />
            </div>

            <button
              type="button"
              onClick={() => void onRefreshFeed(true)}
              disabled={feedRefreshing}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-[#C9A24D]/50 hover:text-slate-950 disabled:opacity-60 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-200 dark:hover:border-[#E2BC5E]/50 whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${feedRefreshing ? 'animate-spin' : ''}`}
              />
              <span>{feedRefreshing ? 'Memperbarui...' : 'Perbarui Feed'}</span>
            </button>
          </div>
        </div>

        {/* Segmented Filter Tabs + Sync Timestamp */}
        <div className="mt-5 flex flex-col gap-3 border-t border-slate-200/80 pt-4 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Kategori BossX News"
            className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/85 p-1 dark:bg-[#0E1729] sm:flex-wrap"
          >
            {SQUARE_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-[#17233B] dark:text-[#F3D78B]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            <span>Sinkronisasi otomatis</span>
            <span aria-hidden="true">·</span>
            <span>
              {feedUpdatedAtMs ? formatClockTime(feedUpdatedAtMs) : 'Memuat...'}
            </span>
          </div>
        </div>
      </section>

      {/* Main 2-Column Square Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left/Main Feed Column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Community Composer */}
          <section
            aria-label="Buat postingan BossX News"
            className="bossx-surface rounded-2xl p-5 sm:p-6"
          >
            <form onSubmit={handlePublishSubmit} className="space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#C9A24D]/45 bg-[#0B0F19] dark:border-[#E2BC5E]/40">
                  {safeMyPhotoURL ? (
                    <img
                      src={safeMyPhotoURL}
                      alt={myDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="font-display text-xs font-bold text-[#E8C76A]">
                      {myInitials}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                      {myDisplayName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">@{myValidatorUid}</span>
                  </div>

                  <textarea
                    rows={3}
                    maxLength={500}
                    value={postContent}
                    onChange={(e) => {
                      setPostContent(e.target.value);
                      if (composerFeedback) setComposerFeedback(null);
                    }}
                    placeholder="Bagikan pandangan pasar, sinyal kripto, atau catatan validator ke BossX News..."
                    className="mt-2.5 w-full resize-none rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#131F38]"
                  />
                </div>
              </div>

              {composerFeedback && (
                <p
                  role="status"
                  className={`text-xs font-medium ${
                    composerFeedback.type === 'success'
                      ? 'text-emerald-600 dark:text-[#22C55E]'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {composerFeedback.text}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/75 pt-3.5 dark:border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Pilih aset terkait"
                    value={postAsset}
                    onChange={(e) => setPostAsset(e.target.value as SquareAssetTag)}
                    className="h-9 rounded-lg border border-slate-200/90 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 focus:border-[#C9A24D] focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-200"
                  >
                    {ASSET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div
                    role="group"
                    aria-label="Sentimen pasar"
                    className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-[#0E1729]"
                  >
                    {SENTIMENT_OPTIONS.map((opt) => {
                      const active = postSentiment === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPostSentiment(opt.id)}
                          aria-pressed={active}
                          className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? opt.id === 'bullish'
                                ? 'bg-emerald-600 text-white dark:bg-[#22C55E] dark:text-slate-950'
                                : opt.id === 'bearish'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-white text-slate-900 shadow-xs dark:bg-[#17233B] dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 tabular-nums">
                    {postContent.length}/500
                  </span>
                  <button
                    type="submit"
                    disabled={publishing || postContent.trim().length === 0}
                    className="bossx-btn-gold inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0 transition-all"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{publishing ? 'Mengirim...' : 'Publikasikan'}</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Feed Stream */}
          <section
            aria-label="Stream Berita dan Komunitas BossX News"
            className="bossx-surface overflow-hidden rounded-2xl"
          >
            {feedLoading ? (
              <div className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="animate-pulse space-y-3 p-5 sm:p-6">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3.5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                    <div className="h-4 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800/70" />
                  </div>
                ))}
              </div>
            ) : feedError && filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
                  {feedError}
                </p>
                <button
                  type="button"
                  onClick={() => void onRefreshFeed(true)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Muat Ulang Feed</span>
                </button>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Belum ada item untuk filter ini
                </p>
                <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
                  {activeTab === 'community'
                    ? 'Jadilah validator pertama yang membagikan analisis di BossX News menggunakan formulir di atas.'
                    : 'Coba ubah kata kunci pencarian atau pilih tab Semua Feed.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                {filteredEntries.map((entry) => {
                  if (entry.kind === 'post') {
                    const {post} = entry;
                    const isMine = post.authorUid === currentUid;
                    const sentimentLabel =
                      post.sentiment === 'bullish'
                        ? 'Bullish'
                        : post.sentiment === 'bearish'
                          ? 'Bearish'
                          : 'Netral';
                    const sentimentColor =
                      post.sentiment === 'bullish'
                        ? 'text-emerald-600 dark:text-[#22C55E]'
                        : post.sentiment === 'bearish'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400';

                    return (
                      <article
                        key={`post-${post.id}`}
                        className="p-5 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.015] sm:p-6"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#C9A24D]/40 bg-[#0B0F19] dark:border-[#E2BC5E]/35">
                              {sanitizeHttpUrl(post.authorPhotoURL) ? (
                                <img
                                  src={sanitizeHttpUrl(post.authorPhotoURL)}
                                  alt={post.authorDisplayName}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="font-display text-xs font-bold text-[#E8C76A]">
                                  {getInitials(post.authorDisplayName)}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {post.authorDisplayName}
                                </span>
                                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  @{post.authorValidatorUid}
                                </span>
                                <span aria-hidden="true" className="text-slate-400">
                                  ·
                                </span>
                                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatRelativeTime(post.createdAtMs, nowMs)}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-2 text-xs">
                                <span className="font-medium text-[#9A7426] dark:text-[#E8C76A]">
                                  Komunitas Validator
                                </span>
                                <span aria-hidden="true" className="text-slate-400">
                                  ·
                                </span>
                                <span className={`inline-flex items-center gap-1 font-semibold ${sentimentColor}`}>
                                  {post.sentiment === 'bullish' && (
                                    <TrendingUp className="h-3 w-3" />
                                  )}
                                  {post.sentiment === 'bearish' && (
                                    <TrendingDown className="h-3 w-3" />
                                  )}
                                  <span>{sentimentLabel}</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          {isMine && (
                            <button
                              type="button"
                              disabled={deletingPostId === post.id}
                              onClick={() => void handleDeleteCommunityPost(post.id)}
                              aria-label="Hapus postingan"
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50 dark:hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>

                        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {post.content}
                        </p>

                        {post.assetTag !== 'GENERAL' && (
                          <div className="mt-3 flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={onNavigateToMarket}
                              className="inline-flex items-center gap-1 font-semibold text-cyan-700 hover:underline dark:text-[#22D3EE] tabular-nums"
                            >
                              <span>${post.assetTag}</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  }

                  const {item} = entry;
                  const isBinance = item.source === 'binance_official';
                  const safeItemUrl = sanitizeHttpUrl(item.url);

                  return (
                    <article
                      key={item.id}
                      className="p-5 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.015] sm:p-6"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-display text-xs font-bold ${
                            isBinance
                              ? 'border-[#C9A24D]/45 bg-[#12161C] text-[#F0B90B]'
                              : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-[#22D3EE]'
                          }`}
                        >
                          {isBinance ? 'BN' : 'CT'}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.sourceLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span
                              className={`font-semibold ${
                                item.category === 'New Listing'
                                  ? 'text-[#9A7426] dark:text-[#E8C76A]'
                                  : isBinance
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-cyan-700 dark:text-[#22D3EE]'
                              }`}
                            >
                              {item.category}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatRelativeTime(item.publishedAtMs, nowMs)}
                            </span>
                          </div>

                          <h2 className="mt-2 font-display text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
                            {safeItemUrl ? (
                              <a
                                href={safeItemUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-[#9A7426] dark:hover:text-[#E8C76A] transition-colors"
                              >
                                {item.title}
                              </a>
                            ) : (
                              <span>{item.title}</span>
                            )}
                          </h2>

                          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {item.summary}
                          </p>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              {item.assets.map((asset) => (
                                <button
                                  key={asset}
                                  type="button"
                                  onClick={onNavigateToMarket}
                                  className="inline-flex items-center gap-0.5 font-semibold text-cyan-700 hover:underline dark:text-[#22D3EE] tabular-nums"
                                >
                                  <span>${asset}</span>
                                  <ArrowUpRight className="h-3 w-3" />
                                </button>
                              ))}
                            </div>

                            {safeItemUrl && (
                              <a
                                href={safeItemUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A7426] hover:underline dark:text-[#E8C76A] whitespace-nowrap"
                              >
                                <span>
                                  {isBinance ? 'Baca di Binance' : 'Baca Artikel'}
                                </span>
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Rail: Live Market Pulse + Binance Highlights */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
          {/* Live Market Pulse */}
          <section className="bossx-surface rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3.5">
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Pasar Kripto Live
              </h2>
              <button
                type="button"
                onClick={onNavigateToMarket}
                className="text-xs font-semibold text-cyan-700 hover:underline dark:text-[#22D3EE] whitespace-nowrap"
              >
                Buka Market
              </button>
            </div>

            <div className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
              {marketTickers.length === 0 ? (
                <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                  Memuat harga live dari Binance...
                </p>
              ) : (
                marketTickers.map((ticker) => {
                  const chg = ticker.change24h ?? 0;
                  const isUp = chg > 0;
                  const isDown = chg < 0;

                  return (
                    <button
                      key={ticker.pair}
                      type="button"
                      onClick={onNavigateToMarket}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CryptoAssetLogo asset={ticker.base} className="h-7 w-7" />
                        <div className="min-w-0">
                          <p className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {ticker.base}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ticker.pair}
                          </p>
                        </div>
                      </div>

                      <div className="text-right tabular-nums">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {formatSpotPrice(ticker.price, ticker.base)}
                        </p>
                        <p
                          className={`text-[11px] font-semibold ${
                            isUp
                              ? 'text-emerald-600 dark:text-[#22C55E]'
                              : isDown
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {ticker.change24h !== null
                            ? `${isUp ? '+' : ''}${chg.toFixed(2)}%`
                            : '--'}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Latest Official Binance Announcements */}
          <section className="bossx-surface rounded-2xl p-5">
            <div className="flex items-center gap-2 pb-3.5">
              <Flame className="h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#E8C76A]" />
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Sorotan Resmi Binance
              </h2>
            </div>

            <div className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
              {binanceHighlights.length === 0 ? (
                <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                  Menunggu pembaruan terbaru dari Binance...
                </p>
              ) : (
                binanceHighlights.map((item) => {
                  const safeHighlightUrl = sanitizeHttpUrl(item.url);
                  if (!safeHighlightUrl) return null;
                  return (
                    <a
                      key={item.id}
                      href={safeHighlightUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block py-3 transition-colors hover:text-[#9A7426] dark:hover:text-[#E8C76A]"
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.category} · {formatRelativeTime(item.publishedAtMs, nowMs)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-slate-800 dark:text-slate-200">
                        {item.title}
                      </p>
                    </a>
                  );
                })
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
