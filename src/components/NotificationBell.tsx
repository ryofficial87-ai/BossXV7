import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CheckCheck,
  Coins,
  ExternalLink,
  Globe,
  KeyRound,
  Newspaper,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {
  AppNotificationItem,
  NotificationCategory,
} from '../types/masternode';
import type {NavMenuId} from '../types/navigation';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';

export interface NotificationBellItem extends AppNotificationItem {
  isRead: boolean;
}

interface NotificationBellProps {
  notifications: NotificationBellItem[];
  unreadCount: number;
  onMarkAsRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onNavigate: (menu: NavMenuId) => void;
}

type NotificationFilterTab = 'all' | 'reward_node' | 'square' | 'transactions';

const FILTER_TABS: Array<{id: NotificationFilterTab; label: string}> = [
  {id: 'all', label: 'Semua'},
  {id: 'reward_node', label: 'Reward & Node'},
  {id: 'square', label: 'BossX News'},
  {id: 'transactions', label: 'Transaksi'},
];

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
  });
}

function getCategoryMeta(category: NotificationCategory) {
  switch (category) {
    case 'claim':
      return {
        label: 'Claim Reward',
        icon: Coins,
        badgeClass:
          'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:border-[#22C55E]/35 dark:bg-[#22C55E]/12 dark:text-[#22C55E]',
      };
    case 'square_news':
      return {
        label: 'BossX News',
        icon: Newspaper,
        badgeClass:
          'border-cyan-500/30 bg-cyan-500/12 text-cyan-700 dark:border-[#00E5FF]/35 dark:bg-[#00E5FF]/12 dark:text-[#22D3EE]',
      };
    case 'square_post':
      return {
        label: 'Komunitas News',
        icon: Globe,
        badgeClass:
          'border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#8A691E] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]',
      };
    case 'node_alert':
      return {
        label: 'Status Node',
        icon: AlertTriangle,
        badgeClass:
          'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/12 dark:text-rose-400',
      };
    case 'p2p':
      return {
        label: 'P2P Transfer',
        icon: ArrowLeftRight,
        badgeClass:
          'border-indigo-500/30 bg-indigo-500/12 text-indigo-700 dark:border-indigo-400/35 dark:bg-indigo-500/12 dark:text-indigo-300',
      };
    case 'referral':
      return {
        label: 'Referral 5%',
        icon: Users,
        badgeClass:
          'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/12 dark:text-[#F3D78B]',
      };
    case 'access_key':
      return {
        label: 'Access Key',
        icon: KeyRound,
        badgeClass:
          'border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#8A691E] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]',
      };
    case 'wallet':
    default:
      return {
        label: 'Wallet & Market',
        icon: Wallet,
        badgeClass:
          'border-sky-500/30 bg-sky-500/12 text-sky-700 dark:border-sky-400/35 dark:bg-sky-500/12 dark:text-sky-300',
      };
  }
}

function matchesTab(
  category: NotificationCategory,
  tab: NotificationFilterTab
): boolean {
  if (tab === 'all') return true;
  if (tab === 'reward_node') {
    return (
      category === 'claim' ||
      category === 'node_alert' ||
      category === 'access_key'
    );
  }
  if (tab === 'square') {
    return category === 'square_news' || category === 'square_post';
  }
  return (
    category === 'p2p' || category === 'referral' || category === 'wallet'
  );
}

export function NotificationBell({
  notifications,
  unreadCount,
  onMarkAsRead,
  onMarkAllRead,
  onClearAll,
  onNavigate,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NotificationFilterTab>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const filteredNotifications = useMemo(
    () => notifications.filter((item) => matchesTab(item.category, activeTab)),
    [notifications, activeTab]
  );

  const hasUrgentUnread = useMemo(
    () => notifications.some((item) => !item.isRead && item.isUrgent),
    [notifications]
  );

  const handleItemClick = (item: NotificationBellItem) => {
    onMarkAsRead(item.id);
    onNavigate(item.targetMenu);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifikasi (${unreadCount} belum dibaca)`
            : 'Pusat Notifikasi'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Pusat Notifikasi"
        className={`relative flex h-10 w-10 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D] ${
          open
            ? 'border-[#C9A24D] bg-[#C9A24D]/12 text-[#8A691E] dark:border-[#E2BC5E] dark:bg-[#E2BC5E]/15 dark:text-[#F3D78B]'
            : 'border-slate-200/80 bg-white text-slate-600 hover:border-[#C9A24D]/45 hover:bg-slate-50 hover:text-slate-950 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-[#E2BC5E]/40 dark:hover:bg-white/[0.06] dark:hover:text-white'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none shadow-sm tabular-nums ${
              hasUrgentUnread
                ? 'bg-rose-500 text-white ring-2 ring-white dark:ring-[#0A0E17]'
                : 'bg-[#C9A24D] text-slate-950 ring-2 ring-white dark:bg-[#E8C76A] dark:ring-[#0A0E17]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute inset-0 animate-ping rounded-full opacity-45 ${
                hasUrgentUnread ? 'bg-rose-500' : 'bg-[#E8C76A]'
              }`}
            />
            <span className="relative z-10">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pusat Notifikasi"
          className="bossx-surface-gold fixed inset-x-3 top-[3.75rem] z-50 flex max-h-[calc(100dvh-5rem)] flex-col overflow-hidden rounded-2xl shadow-[0_24px_56px_rgba(15,23,42,0.2)] dark:shadow-[0_28px_68px_rgba(0,0,0,0.82)] sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-[416px]"
        >
          {/* Dropdown Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3.5 dark:border-white/[0.07]">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Notifikasi
              </h2>
              {unreadCount > 0 && (
                <span className="font-mono text-[11px] font-semibold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                  · {unreadCount} baru
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white transition-colors"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-[#9A7426] dark:text-[#E8C76A]" />
                  <span>Tandai dibaca</span>
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  title="Bersihkan notifikasi"
                  aria-label="Bersihkan notifikasi"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/75 bg-slate-50/70 px-3 py-2 dark:border-white/[0.06] dark:bg-[#0E1729]/70">
            {FILTER_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              const tabUnread = notifications.filter(
                (item) => !item.isRead && matchesTab(item.category, tab.id)
              ).length;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-[#17233B] dark:text-[#F3D78B]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tabUnread > 0 && (
                    <span className="rounded bg-[#C9A24D]/20 px-1 font-mono text-[10px] font-bold text-[#8A691E] dark:bg-[#E2BC5E]/20 dark:text-[#E8C76A] tabular-nums">
                      {tabUnread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Notification Items List */}
          <div className="min-h-0 flex-1 max-h-[min(380px,calc(100dvh-13rem))] overflow-y-auto divide-y divide-slate-200/75 dark:divide-white/[0.06]">
            {filteredNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-400 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <Bell className="h-4 w-4" />
                </span>
                <p className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Belum ada notifikasi di kategori ini
                </p>
                <p className="max-w-[260px] text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Notifikasi Claim Reward, berita baru BossX News, transfer P2P, dan status node akan muncul otomatis di sini.
                </p>
              </div>
            ) : (
              filteredNotifications.map((item) => {
                const meta = getCategoryMeta(item.category);
                const Icon = meta.icon;

                return (
                  <div
                    key={item.id}
                    className={`group relative flex items-start gap-3 px-4 py-3.5 transition-colors ${
                      !item.isRead
                        ? 'bg-[#C9A24D]/[0.05] hover:bg-[#C9A24D]/[0.09] dark:bg-[#E2BC5E]/[0.05] dark:hover:bg-[#E2BC5E]/[0.09]'
                        : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.025]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleItemClick(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#C9A24D]"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${meta.badgeClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {meta.label}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              {formatRelativeTime(item.timestampMs, nowMs)}
                            </span>
                            {!item.isRead && (
                              <span
                                aria-label="Belum dibaca"
                                className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                                  item.isUrgent
                                    ? 'text-rose-500'
                                    : 'text-[#9A7426] dark:text-[#E8C76A]'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    item.isUrgent
                                      ? 'bg-rose-500'
                                      : 'bg-[#C9A24D] dark:bg-[#E8C76A]'
                                  }`}
                                />
                                <span>Baru</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="mt-0.5 font-display text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.message}
                        </p>
                      </div>
                    </button>

                    {sanitizeHttpUrl(item.externalUrl) && (
                      <a
                        href={sanitizeHttpUrl(item.externalUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onMarkAsRead(item.id)}
                        title="Buka berita sumber"
                        aria-label="Buka berita sumber"
                        className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 text-slate-400 hover:border-[#C9A24D]/50 hover:text-[#9A7426] dark:border-white/[0.08] dark:hover:border-[#E2BC5E]/40 dark:hover:text-[#E8C76A] transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
