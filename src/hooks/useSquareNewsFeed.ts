import {useCallback, useEffect, useRef, useState} from 'react';
import type {SquareFeedItem, SquareFeedResponse} from '../types/masternode';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';
import {
  EMPTY_NOTIF_PREFS,
  loadNotifPrefs,
  sanitizeDiscoveredNewsAt,
  saveNotifPrefs,
  type PersistedNotifPrefs,
} from '../utils/notifStorage';

interface UseSquareNewsFeedOptions {
  currentUid: string | null;
  cloudDataLoaded: boolean;
  showToast: (message: string) => void;
}

export function useSquareNewsFeed({
  currentUid,
  cloudDataLoaded,
  showToast,
}: UseSquareNewsFeedOptions) {
  const [squareFeedItems, setSquareFeedItems] = useState<SquareFeedItem[]>([]);
  const [feedUpdatedAtMs, setFeedUpdatedAtMs] = useState<number | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [notifPrefs, setNotifPrefs] =
    useState<PersistedNotifPrefs>(EMPTY_NOTIF_PREFS);

  const notifPrefsRef = useRef<PersistedNotifPrefs>(notifPrefs);
  notifPrefsRef.current = notifPrefs;
  const hasCompletedFirstFetchRef = useRef(false);
  const feedAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      feedAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!currentUid) {
      setNotifPrefs(EMPTY_NOTIF_PREFS);
      notifPrefsRef.current = EMPTY_NOTIF_PREFS;
      hasCompletedFirstFetchRef.current = false;
      return;
    }
    const loaded = loadNotifPrefs(currentUid);
    notifPrefsRef.current = loaded;
    setNotifPrefs(loaded);
  }, [currentUid]);

  const updateNotifPrefs = useCallback(
    (updater: (prev: PersistedNotifPrefs) => PersistedNotifPrefs) => {
      if (!currentUid) return;
      const next = updater(notifPrefsRef.current);
      notifPrefsRef.current = next;
      saveNotifPrefs(currentUid, next);
      setNotifPrefs(next);
    },
    [currentUid]
  );

  const syncSquareFeedItems = useCallback(
    (items: SquareFeedItem[], notifyOnNew = true) => {
      if (!Array.isArray(items) || items.length === 0) return;
      const sorted = [...items].sort((a, b) => b.publishedAtMs - a.publishedAtMs);
      setSquareFeedItems(sorted);

      if (!currentUid) return;

      const nowMs = Date.now();
      const prev = notifPrefsRef.current;
      const incomingIds = sorted.map((item) => item.id);

      if (!prev.newsInitialized || (prev.newsNotifVersion ?? 1) < 2) {
        const unreadBatch = prev.clearedBeforeMs === 0 ? sorted.slice(0, 10) : [];
        const unreadBatchNotifIds = new Set(
          unreadBatch.map((item) => `sqnews-${item.id}`)
        );
        const olderReadIds = sorted
          .slice(10)
          .map((item) => `sqnews-${item.id}`);
        const initialDiscovered = {...prev.discoveredNewsAt};
        unreadBatch.forEach((item, idx) => {
          if (!initialDiscovered[item.id]) {
            initialDiscovered[item.id] = nowMs - idx;
          }
        });
        const next: PersistedNotifPrefs = {
          ...prev,
          readIds: Array.from(
            new Set([
              ...prev.readIds.filter((id) => !unreadBatchNotifIds.has(id)),
              ...olderReadIds,
            ])
          ).slice(-350),
          knownNewsIds: Array.from(
            new Set([...prev.knownNewsIds, ...incomingIds])
          ).slice(-250),
          newsInitialized: true,
          newsNotifVersion: 2,
          discoveredNewsAt: sanitizeDiscoveredNewsAt(initialDiscovered),
        };
        notifPrefsRef.current = next;
        saveNotifPrefs(currentUid, next);
        setNotifPrefs(next);
        return;
      }

      const knownSet = new Set(prev.knownNewsIds);
      const brandNew = sorted.filter((item) => !knownSet.has(item.id));
      if (brandNew.length === 0) return;

      const brandNewNotifIds = new Set(brandNew.map((item) => `sqnews-${item.id}`));
      const nextDiscovered = {...prev.discoveredNewsAt};
      brandNew.forEach((item, idx) => {
        nextDiscovered[item.id] = nowMs - idx;
      });

      const next: PersistedNotifPrefs = {
        ...prev,
        newsNotifVersion: 2,
        readIds: prev.readIds.filter((id) => !brandNewNotifIds.has(id)),
        knownNewsIds: Array.from(
          new Set([...prev.knownNewsIds, ...incomingIds])
        ).slice(-250),
        discoveredNewsAt: sanitizeDiscoveredNewsAt(nextDiscovered),
      };
      notifPrefsRef.current = next;
      saveNotifPrefs(currentUid, next);
      setNotifPrefs(next);

      if (notifyOnNew && brandNew[0]?.title) {
        const title = brandNew[0].title;
        const prefix =
          brandNew.length > 1
            ? `${brandNew.length} berita baru BossX News: `
            : 'Berita baru BossX News: ';
        showToast(
          `${prefix}${title.length > 55 ? `${title.slice(0, 52)}...` : title}`
        );
      }
    },
    [currentUid, showToast]
  );

  const refreshSquareFeed = useCallback(
    async (forceRefresh = false, showRefreshingSpinner = forceRefresh) => {
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (showRefreshingSpinner) {
        setFeedRefreshing(true);
      }
      try {
        const res = await fetch(
          `/api/square/feed${forceRefresh ? '?refresh=1' : ''}`,
          {cache: 'no-store', signal: controller.signal}
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as SquareFeedResponse;
        if (!isMountedRef.current || controller.signal.aborted) return;

        const nextItems = Array.isArray(data.items)
          ? data.items.map((item) => ({
              ...item,
              url: sanitizeHttpUrl(item.url) || 'https://www.binance.com/en/support/announcement',
            }))
          : [];
        const notify =
          hasCompletedFirstFetchRef.current || notifPrefsRef.current.newsInitialized;
        hasCompletedFirstFetchRef.current = true;
        syncSquareFeedItems(nextItems, notify);
        setFeedUpdatedAtMs(data.updatedAtMs || Date.now());
        setFeedError(null);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!isMountedRef.current) return;
        setFeedError(
          'Gagal memuat feed berita otomatis. Silakan coba perbarui lagi.'
        );
      } finally {
        if (isMountedRef.current && feedAbortRef.current === controller) {
          feedAbortRef.current = null;
          setFeedLoading(false);
          if (showRefreshingSpinner) {
            setFeedRefreshing(false);
          }
        }
      }
    },
    [syncSquareFeedItems]
  );

  useEffect(() => {
    if (!currentUid || !cloudDataLoaded) return;
    let cancelled = false;

    const runPoll = async (forceRefresh: boolean) => {
      if (cancelled) return;
      await refreshSquareFeed(forceRefresh, false);
    };

    void runPoll(false);
    const timer = window.setInterval(() => {
      void runPoll(true);
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cloudDataLoaded, currentUid, refreshSquareFeed]);

  return {
    squareFeedItems,
    feedUpdatedAtMs,
    feedLoading,
    feedRefreshing,
    feedError,
    refreshSquareFeed,
    notifPrefs,
    updateNotifPrefs,
  };
}
