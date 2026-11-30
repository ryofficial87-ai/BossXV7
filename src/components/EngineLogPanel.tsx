import {
  AlertTriangle,
  Check,
  Info,
  RotateCcw,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import type {EngineLogEntry, LogFilter, LogLevel} from '../types/masternode';

interface EngineLogPanelProps {
  logs: EngineLogEntry[];
  onResetState: () => void;
  onClearLogs: () => void;
}

const LEVEL_STYLES: Record<
  LogLevel,
  {
    tag: string;
    tagClass: string;
    messageClass: string;
  }
> = {
  success: {
    tag: 'ACCEPTED',
    tagClass: 'text-[#22C55E]',
    messageClass: 'text-emerald-200',
  },
  info: {
    tag: 'MINER',
    tagClass: 'text-[#38BDF8]',
    messageClass: 'text-slate-200',
  },
  warning: {
    tag: 'WARN',
    tagClass: 'text-[#F59E0B]',
    messageClass: 'text-amber-200',
  },
  error: {
    tag: 'REJECTED',
    tagClass: 'text-[#F87171]',
    messageClass: 'text-rose-200',
  },
};

const FILTER_OPTIONS: {id: LogFilter; label: string; icon?: typeof Info}[] = [
  {id: 'all', label: 'All'},
  {id: 'success', label: 'Success', icon: Check},
  {id: 'info', label: 'Info', icon: Info},
  {id: 'warning', label: 'Warning', icon: AlertTriangle},
  {id: 'error', label: 'Error', icon: X},
];

export const EngineLogPanel = memo(function EngineLogPanel({
  logs,
  onResetState,
  onClearLogs,
}: EngineLogPanelProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((entry) => entry.level === filter);
  }, [logs, filter]);

  const latestLogId = filteredLogs[filteredLogs.length - 1]?.id ?? '';

  useEffect(() => {
    stickToBottomRef.current = true;
  }, [filter]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [filteredLogs.length, latestLogId, filter]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom <= 48;
  };

  return (
    <section
      aria-label="Log Engine Master Access"
      className="bossx-surface rounded-2xl p-5 sm:p-6"
    >
      {/* Top Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10 dark:text-[#22D3EE]"
          >
            <Terminal className="h-4 w-4" />
          </span>

          <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
            <h2 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-normal sm:whitespace-nowrap">
              Log Engine Master Access
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredLogs.length} / {logs.length} logs
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Log Level Filters */}
          <div
            role="group"
            aria-label="Filter level log"
            className="flex flex-wrap items-center gap-1.5"
          >
            {FILTER_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isActive = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  aria-pressed={isActive}
                  className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE] ${
                    isActive
                      ? 'border-cyan-600 bg-cyan-600 text-white dark:border-[#00E5FF] dark:bg-[#00E5FF] dark:text-slate-950'
                      : 'border-slate-200/90 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#070B13] dark:text-slate-300 dark:hover:border-white/[0.16] dark:hover:text-white'
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" strokeWidth={2} />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 sm:pl-1">
            <button
              type="button"
              onClick={onResetState}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={onClearLogs}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2.1} />
              <span>Clear</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bitcoin-Style Miner Terminal Log Viewport (bottom-up stream) */}
      <div className="terminal-log-stream mt-4 rounded-xl border border-slate-300/80 bg-[#050810] p-3.5 font-mono text-[12px] leading-relaxed text-slate-200 shadow-inner dark:border-white/[0.08] dark:bg-[#04060C]">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="max-h-[240px] overflow-y-auto pr-1"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex min-h-[180px] items-center justify-center px-4 py-4 text-center text-xs text-slate-500">
              {logs.length === 0
                ? '[IDLE] Log buffer kosong. Nyalakan dial Power atau redeem Access Key untuk memulai mining log.'
                : `[FILTER] Tidak ada baris log untuk kategori "${filter}".`}
            </div>
          ) : (
            <div className="flex min-h-[180px] flex-col justify-end space-y-0.5">
              {filteredLogs.map((entry) => {
                const levelConfig = LEVEL_STYLES[entry.level];
                const isAutoClaimCycle =
                  entry.level === 'success' &&
                  entry.message.startsWith('Auto-claim cycle');

                return (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap items-start gap-x-2.5 gap-y-0.5 rounded px-2 py-1 transition-colors duration-100 sm:flex-nowrap ${
                      isAutoClaimCycle
                        ? 'border-l-2 border-[#E2BC5E] bg-gradient-to-r from-[#C9A24D]/14 via-[#E2BC5E]/6 to-transparent hover:from-[#C9A24D]/20'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <span
                      className={`tabular-nums whitespace-nowrap shrink-0 ${
                        isAutoClaimCycle ? 'text-[#C9A24D]' : 'text-slate-500'
                      }`}
                    >
                      [{entry.timestamp}]
                    </span>

                    <span
                      className={`w-[78px] shrink-0 font-semibold whitespace-nowrap ${
                        isAutoClaimCycle
                          ? 'text-[#E8C76A]'
                          : levelConfig.tagClass
                      }`}
                    >
                      [{levelConfig.tag}]
                    </span>

                    <span
                      className={`min-w-0 break-words ${
                        isAutoClaimCycle
                          ? 'font-medium text-[#F7E2A4]'
                          : levelConfig.messageClass
                      }`}
                    >
                      {entry.message}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
