import {LogOut, Menu, PanelLeftClose, PanelLeftOpen} from 'lucide-react';
import {memo, useEffect, useState} from 'react';
import type {NavMenuId} from '../types/navigation';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';
import {
  NotificationBell,
  type NotificationBellItem,
} from './NotificationBell';

interface HeaderProps {
  activeMenuLabel?: string;
  sidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onOpenMobileSidebar: () => void;
  displayName: string;
  validatorUid: string;
  photoURL: string;
  onSignOut: () => void;
  notifications: NotificationBellItem[];
  unreadNotificationCount: number;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  onNavigate: (menu: NavMenuId) => void;
}

const HARI_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

function formatWaktuIndonesia(date: Date) {
  const hari = HARI_ID[date.getDay()];
  const tanggal = String(date.getDate()).padStart(2, '0');
  const bulan = BULAN_ID[date.getMonth()];
  const tahun = date.getFullYear();

  const jam = String(date.getHours()).padStart(2, '0');
  const menit = String(date.getMinutes()).padStart(2, '0');
  const detik = String(date.getSeconds()).padStart(2, '0');

  return {
    tanggalLengkap: `${hari}, ${tanggal} ${bulan} ${tahun}`,
    waktuLengkap: `${jam}:${menit}:${detik}`,
  };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Header = memo(function Header({
  activeMenuLabel,
  sidebarCollapsed,
  onToggleSidebarCollapse,
  onOpenMobileSidebar,
  displayName,
  validatorUid,
  photoURL,
  onSignOut,
  notifications,
  unreadNotificationCount,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onNavigate,
}: HeaderProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [photoURL]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const {tanggalLengkap, waktuLengkap} = formatWaktuIndonesia(now);
  const initials = getInitials(displayName);
  const safePhotoURL = sanitizeHttpUrl(photoURL);

  return (
    <header className="sticky top-0 z-30 flex h-14 sm:h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0A0E17]/85 sm:gap-3 sm:px-6 lg:px-8">
      {/* Left: Sidebar Toggle, Breadcrumb Context & Live DateTime */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Buka menu navigasi"
          className="flex h-10 w-10 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200/85 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white lg:hidden transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          onClick={onToggleSidebarCollapse}
          aria-label={sidebarCollapsed ? 'Lebarkan sidebar' : 'Ringkaskan sidebar'}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/85 bg-white text-slate-600 hover:border-[#C9A24D]/45 hover:bg-slate-50 hover:text-slate-950 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:border-[#E2BC5E]/40 dark:hover:bg-white/[0.06] dark:hover:text-white lg:flex transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        {activeMenuLabel && (
          <div className="hidden items-center gap-2 border-r border-slate-200/80 pr-3.5 text-xs dark:border-white/[0.08] md:flex">
            <span className="font-medium text-slate-400 dark:text-slate-500">
              BossX
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              /
            </span>
            <span className="font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {activeMenuLabel}
            </span>
          </div>
        )}

        <time
          dateTime={now.toISOString()}
          className="flex min-w-0 flex-col justify-center gap-0.5 leading-snug"
        >
          <span className="font-mono text-sm font-bold tracking-tight text-[#9A7426] dark:text-[#E8C76A] tabular-nums sm:text-[19px] whitespace-nowrap">
            {waktuLengkap}
          </span>
          <span className="hidden truncate font-sans text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums sm:block sm:text-[13px]">
            {tanggalLengkap}
          </span>
        </time>
      </div>

      {/* Right Corner: Notification Bell, Sovereign Profile & Logout */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <NotificationBell
          notifications={notifications}
          unreadCount={unreadNotificationCount}
          onMarkAsRead={onMarkNotificationRead}
          onMarkAllRead={onMarkAllNotificationsRead}
          onClearAll={onClearNotifications}
          onNavigate={onNavigate}
        />

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/85 bg-slate-50/85 px-2 py-1 dark:border-white/[0.08] dark:bg-white/[0.03] sm:gap-2.5 sm:px-3 sm:py-1.5">
          <div className="relative flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#C9A24D]/50 bg-[#0B0F19] shadow-xs dark:border-[#E2BC5E]/40">
            {safePhotoURL && !avatarError ? (
              <img
                src={safePhotoURL}
                alt={`Foto profil ${displayName}`}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-xs font-bold tracking-tight text-[#E8C76A]">
                {initials}
              </span>
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="max-w-[66px] truncate font-display text-xs font-semibold text-slate-900 dark:text-slate-100 sm:max-w-[180px] sm:text-[13px] whitespace-nowrap">
              {displayName}
            </p>
            <p className="max-w-[66px] truncate font-mono text-[10px] font-medium text-[#9A7426] dark:text-[#E8C76A] tabular-nums sm:max-w-none sm:text-[11px] whitespace-nowrap">
              UID: {validatorUid}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title="Keluar akun"
          aria-label="Keluar akun"
          className="flex h-10 w-10 min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-0 sm:min-w-0 shrink-0 items-center justify-center rounded-xl border border-slate-200/85 bg-white text-slate-600 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:border-rose-400/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
});
