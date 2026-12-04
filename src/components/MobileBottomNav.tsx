import {
  CandlestickChart,
  KeyRound,
  LayoutDashboard,
  Menu,
  Newspaper,
} from 'lucide-react';
import {memo} from 'react';
import type {NavMenuId} from '../types/navigation';

interface MobileBottomNavProps {
  activeMenu: NavMenuId;
  onSelectMenu: (menu: NavMenuId) => void;
  onOpenMenuDrawer: () => void;
  unreadNewsCount?: number;
  unreadChatCount?: number;
  hasProactiveAlert?: boolean;
}

const PRIMARY_ITEMS: Array<{
  id: NavMenuId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
  {id: 'accesskey', label: 'Access Key', icon: KeyRound},
  {id: 'market', label: 'Market', icon: CandlestickChart},
  {id: 'square', label: 'News', icon: Newspaper},
];

const SECONDARY_MENUS: NavMenuId[] = [
  'deposit',
  'withdrawal',
  'p2p',
  'chatroom',
  'referral',
  'setting',
];

export const MobileBottomNav = memo(function MobileBottomNav({
  activeMenu,
  onSelectMenu,
  onOpenMenuDrawer,
  unreadNewsCount = 0,
  unreadChatCount = 0,
  hasProactiveAlert = false,
}: MobileBottomNavProps) {
  const isMoreActive = SECONDARY_MENUS.includes(activeMenu);

  return (
    <nav
      aria-label="Navigasi cepat seluler"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/85 bg-white/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0A0E17]/95 md:hidden"
    >
      <div className="mx-auto grid h-14 max-w-lg grid-cols-5 items-center px-1.5">
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeMenu === item.id;
          const showNewsBadge = item.id === 'square' && unreadNewsCount > 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMenu(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors focus-visible:outline-2 focus-visible:outline-[#C9A24D] ${
                isActive
                  ? 'text-[#9A7426] dark:text-[#E8C76A]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <Icon className="h-4.5 w-4.5" strokeWidth={isActive ? 2.25 : 1.85} />
                {showNewsBadge && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-600 px-1 font-mono text-[9px] font-bold leading-none text-white dark:bg-[#00E5FF] dark:text-slate-950 tabular-nums">
                    {unreadNewsCount > 9 ? '9+' : unreadNewsCount}
                  </span>
                )}
              </span>
              <span
                className={`truncate font-display text-[10px] leading-tight tracking-tight ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenuDrawer}
          aria-label="Buka semua menu dan BossX AI Agent"
          className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors focus-visible:outline-2 focus-visible:outline-[#C9A24D] ${
            isMoreActive
              ? 'text-[#9A7426] dark:text-[#E8C76A]'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <span className="relative flex h-5 w-5 items-center justify-center">
            <Menu className="h-4.5 w-4.5" strokeWidth={isMoreActive ? 2.25 : 1.85} />
            {(hasProactiveAlert || unreadChatCount > 0) && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#0A0E17]"
              />
            )}
          </span>
          <span
            className={`truncate font-display text-[10px] leading-tight tracking-tight ${
              isMoreActive ? 'font-bold' : 'font-medium'
            }`}
          >
            Menu
          </span>
        </button>
      </div>
    </nav>
  );
});
