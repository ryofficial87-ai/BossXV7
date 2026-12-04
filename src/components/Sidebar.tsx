import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bot,
  CandlestickChart,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  Newspaper,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {memo} from 'react';
import type {NavMenuId} from '../types/navigation';
import {NAV_MENUS} from '../types/navigation';
import {BossXLogo} from './BossXLogo';

interface SidebarProps {
  activeMenu: NavMenuId;
  onSelectMenu: (id: NavMenuId) => void;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
  hasProactiveAlert?: boolean;
  unreadNewsCount?: number;
  unreadChatCount?: number;
}

const MENU_ICONS: Record<NavMenuId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  accesskey: KeyRound,
  deposit: ArrowDownToLine,
  withdrawal: ArrowUpFromLine,
  p2p: ArrowLeftRight,
  market: CandlestickChart,
  square: Newspaper,
  chatroom: MessageSquare,
  referral: Users,
  setting: Settings,
};

export const Sidebar = memo(function Sidebar({
  activeMenu,
  onSelectMenu,
  collapsed,
  mobileOpen,
  onCloseMobile,
  agentOpen,
  onToggleAgent,
  hasProactiveAlert = false,
  unreadNewsCount = 0,
  unreadChatCount = 0,
}: SidebarProps) {
  const handleItemClick = (id: NavMenuId) => {
    onSelectMenu(id);
    onCloseMobile();
  };

  const handleAgentClick = () => {
    onToggleAgent();
    onCloseMobile();
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col border-r border-slate-200/80 bg-white dark:border-white/[0.07] dark:bg-[#0A0E17]">
        {/* Brand Header Zone */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-200/80 dark:border-white/[0.07] ${
            isCompact ? 'justify-center px-3' : 'justify-between px-5'
          }`}
        >
          <BossXLogo collapsed={isCompact} />

          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Tutup menu navigasi"
              className="flex h-10 w-10 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-400 dark:hover:text-white transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Menu Zone */}
        <nav
          aria-label="Navigasi utama"
          className={`flex-1 overflow-y-auto py-5 ${isCompact ? 'px-2.5' : 'px-3.5'}`}
        >
          {!isCompact && (
            <p className="mb-2.5 px-3 font-display text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500 whitespace-nowrap">
              Menu Utama
            </p>
          )}

          <ul className="space-y-1">
            {NAV_MENUS.map((item) => {
              const Icon = MENU_ICONS[item.id];
              const isActive = activeMenu === item.id;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleItemClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    title={isCompact ? item.label : undefined}
                    className={`group relative flex w-full min-h-[44px] items-center rounded-xl border text-left transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D] ${
                      isCompact ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
                    } ${
                      isActive
                        ? 'border-[#C9A24D]/40 bg-gradient-to-r from-[#C9A24D]/[0.13] via-[#C9A24D]/[0.05] to-transparent text-slate-950 shadow-[inset_0_1px_0_rgba(243,215,139,0.2)] dark:border-[#E2BC5E]/30 dark:from-[#E2BC5E]/[0.14] dark:via-[#E2BC5E]/[0.05] dark:to-transparent dark:text-[#F8FAFC]'
                        : 'border-transparent text-slate-600 hover:border-slate-200/70 hover:bg-slate-50/90 hover:text-slate-950 dark:text-slate-400 dark:hover:border-white/[0.06] dark:hover:bg-white/[0.035] dark:hover:text-slate-100'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${
                        isActive
                          ? 'border-[#C9A24D]/45 bg-[#C9A24D]/15 text-[#9A7426] dark:border-[#E2BC5E]/40 dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]'
                          : 'border-slate-200/80 bg-slate-50 text-slate-500 group-hover:border-slate-300 group-hover:text-slate-900 dark:border-white/[0.07] dark:bg-white/[0.025] dark:text-slate-400 dark:group-hover:border-white/[0.12] dark:group-hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={isActive ? 2.1 : 1.85} />
                    </span>

                    {!isCompact && (
                      <span
                        className={`font-display text-[13.5px] tracking-tight whitespace-nowrap shrink-0 ${
                          isActive ? 'font-bold' : 'font-medium'
                        }`}
                      >
                        {item.label}
                      </span>
                    )}

                    {!isCompact && item.id === 'square' && unreadNewsCount > 0 && (
                      <span className="ml-auto rounded px-1.5 py-0.5 font-mono text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:bg-[#00E5FF]/15 dark:text-[#22D3EE] tabular-nums">
                        {unreadNewsCount > 99 ? '99+' : unreadNewsCount}
                      </span>
                    )}

                    {!isCompact && item.id === 'chatroom' && unreadChatCount > 0 && (
                      <span className="ml-auto rounded px-1.5 py-0.5 font-mono text-[10px] font-bold bg-[#C9A24D]/20 text-[#8A691E] dark:bg-[#E2BC5E]/20 dark:text-[#F3D78B] tabular-nums">
                        {unreadChatCount > 99 ? '99+' : unreadChatCount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Bottom-Left BossX AI Agent Trigger */}
        <div
          className={`shrink-0 border-t border-slate-200/75 p-3 dark:border-white/[0.06] ${
            isMobileDrawer ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
          } ${isCompact ? 'flex justify-center' : ''}`}
        >
          <button
            type="button"
            onClick={handleAgentClick}
            aria-expanded={agentOpen}
            title={
              hasProactiveAlert
                ? 'BossX AI Agent · Peringatan Node Off'
                : 'BossX AI Agent'
            }
            className={`group relative flex items-center rounded-xl border transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
              isCompact
                ? 'h-11 w-11 justify-center p-0'
                : 'w-full justify-between gap-3 px-3 py-2.5 text-left'
            } ${
              hasProactiveAlert
                ? 'border-amber-500/65 bg-gradient-to-r from-amber-500/14 via-rose-500/8 to-white dark:border-amber-400/55 dark:from-amber-500/18 dark:via-rose-500/8 dark:to-[#0E1525]'
                : agentOpen
                  ? 'border-cyan-600/50 bg-gradient-to-r from-cyan-500/12 via-[#C9A24D]/8 to-white dark:border-[#00E5FF]/45 dark:from-[#00E5FF]/14 dark:via-[#E2BC5E]/8 dark:to-[#0E1525]'
                  : 'border-[#C9A24D]/35 bg-gradient-to-r from-[#C9A24D]/[0.07] via-white to-white hover:border-[#C9A24D]/60 dark:border-[#E2BC5E]/28 dark:from-[#12192B] dark:via-[#0D1322] dark:to-[#0F1627] dark:hover:border-[#E2BC5E]/55'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  hasProactiveAlert
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:border-amber-400/45 dark:text-amber-300'
                    : 'border-[#C9A24D]/40 bg-[#C9A24D]/15 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]'
                }`}
              >
                <Bot className="h-4 w-4" strokeWidth={2.1} />
              </span>

              {!isCompact && (
                <div className="min-w-0 leading-tight">
                  <p className="truncate font-display text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    BossX AI Agent
                  </p>
                  <p
                    className={`mt-0.5 truncate text-[11px] whitespace-nowrap ${
                      hasProactiveAlert
                        ? 'font-semibold text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {hasProactiveAlert ? 'Peringatan · Node Off' : 'Audit & Pengawas Node'}
                  </p>
                </div>
              )}
            </div>

            {!isCompact && (
              <ChevronRight
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 dark:text-slate-500 ${
                  agentOpen ? 'rotate-90 text-cyan-600 dark:text-[#22D3EE]' : ''
                }`}
              />
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block ${
          collapsed ? 'w-[74px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-dvh">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi BossX"
        >
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity duration-200"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full w-[272px] max-w-[85vw]">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}
    </>
  );
});
