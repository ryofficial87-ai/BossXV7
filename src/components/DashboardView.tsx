import {Gift, KeyRound, Lock, Wallet} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import type {AccessKeyItem, EngineLogEntry} from '../types/masternode';
import type {NavMenuId} from '../types/navigation';
import {
  MAX_ACCESS_KEYS,
  getKeyRemainingSeconds,
  summarizeAccessKeys,
} from '../utils/masternodeEngine';
import {BossXLogoMark} from './BossXLogo';
import {BreakingNewsTicker} from './BreakingNewsTicker';
import {CipherWheel} from './CipherWheel';
import {CryptoAssetLogo} from './CryptoAssetLogo';
import {EngineLogPanel} from './EngineLogPanel';
import {MarketTickerBar} from './MarketTickerBar';
import {RunningValidatorIcon} from './RunningValidatorIcon';
import {ValidatorInfoPanel} from './ValidatorInfoPanel';

interface DashboardViewProps {
  accessKeys?: AccessKeyItem[];
  activeKeyCode: string | null;
  activeStakeAmount: number;
  rewardPerSecond: number;
  isRunning: boolean;
  hasStarted: boolean;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  usdtBalance: number;
  bossxBalance: number;
  logs: EngineLogEntry[];
  onRedeemKey: (code: string) => {ok: boolean; message: string};
  onToggleRunning: () => void;
  onClaimToWallet: () => void;
  onResetState: () => void;
  onClearLogs: () => void;
  onNavigate: (menu: NavMenuId) => void;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds].map((v) => String(v).padStart(2, '0')).join(':');
}

function getSecondsUntilNextSixAm(now: Date): number {
  const currentSecOfDay =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const sixAmSec = 6 * 3600;
  if (currentSecOfDay === sixAmSec) return 0;
  if (currentSecOfDay < sixAmSec) return sixAmSec - currentSecOfDay;
  return 24 * 3600 - currentSecOfDay + sixAmSec;
}

export function DashboardView({
  accessKeys = [],
  activeKeyCode,
  activeStakeAmount,
  rewardPerSecond,
  isRunning,
  hasStarted,
  remainingSeconds,
  sessionReward,
  pendingReward,
  autoClaimSeconds,
  usdtBalance,
  bossxBalance,
  logs,
  onRedeemKey,
  onToggleRunning,
  onClaimToWallet,
  onResetState,
  onClearLogs,
  onNavigate,
}: DashboardViewProps) {
  const [keyInput, setKeyInput] = useState('');
  const [secondsUntilSixAm, setSecondsUntilSixAm] = useState<number>(() =>
    getSecondsUntilNextSixAm(new Date())
  );
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const updateClock = () => {
      setSecondsUntilSixAm(getSecondsUntilNextSixAm(new Date()));
    };
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const keySummary = summarizeAccessKeys(accessKeys);
  const redeemedCount = keySummary.redeemedKeys.length;
  const hasReachedRedeemLimit = redeemedCount >= MAX_ACCESS_KEYS;
  const hasAnyActiveContract =
    keySummary.activeKeys.length > 0 ||
    (redeemedCount === 0 && Boolean(activeKeyCode) && remainingSeconds > 0);
  const unusedReadyKey = keySummary.unusedKeys[0] ?? null;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasReachedRedeemLimit) return;
    const result = onRedeemKey(keyInput);
    if (result.ok) {
      setRedeemFeedback({type: 'success', text: result.message});
      setKeyInput('');
    } else {
      setRedeemFeedback({type: 'error', text: result.message});
    }
  };

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Breaking News Banner */}
      <BreakingNewsTicker />

      {/* Real-Time Market Price Strip */}
      <MarketTickerBar />

      <section
        aria-label="Dashboard Master Access BossX"
        className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4"
      >
        {/* 1. Redeem Access Key (Up to 5 Slots) */}
        <article className="bossx-surface flex flex-col justify-between rounded-2xl p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Redeem Access Key
              </h2>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                Slot Terpasang: {redeemedCount}/{MAX_ACCESS_KEYS}
              </p>
            </div>
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/10 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]"
            >
              <KeyRound className="h-4.5 w-4.5" />
            </span>
          </div>

          <div className="my-4 flex flex-1 flex-col justify-center">
            {redeemedCount > 0 ? (
              <div className="bossx-well rounded-xl px-3.5 py-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    Total Stake Aktif
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-[#22C55E] tabular-nums">
                    {keySummary.totalActiveStake.toFixed(2)} BossX
                  </span>
                </div>

                <ul className="mt-2.5 max-h-[104px] space-y-1.5 overflow-y-auto pr-0.5">
                  {keySummary.redeemedKeys.map((slotKey, idx) => {
                    const remSec = getKeyRemainingSeconds(slotKey);
                    const isExpired = Boolean(slotKey.hasStarted) && remSec <= 0;
                    return (
                      <li
                        key={slotKey.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] dark:border-white/[0.06] dark:bg-[#070B13]"
                      >
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          #{idx + 1} · {slotKey.code.slice(0, 8)}...
                        </span>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            isExpired
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-[#22C55E]'
                          }`}
                        >
                          {slotKey.stakeAmount.toFixed(0)} BossX
                          {isExpired ? ' (Habis)' : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : activeKeyCode ? (
              <div className="bossx-well rounded-xl px-4 py-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Access Key Terpasang
                </p>
                <p className="mt-1 truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {activeKeyCode}
                </p>
                <p className="mt-2 font-mono text-[11px] font-semibold text-emerald-700 dark:text-[#22C55E] tabular-nums">
                  Stake {activeStakeAmount.toFixed(2)} BossX
                </p>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Masukkan kode 25 karakter Access Key Anda (maksimal {MAX_ACCESS_KEYS} key per akun). Cukup 1x klik Power ON untuk menjalankan semua slot aktif.
              </p>
            )}

            {!hasReachedRedeemLimit && unusedReadyKey && !keyInput && (
              <button
                type="button"
                onClick={() => {
                  setKeyInput(unusedReadyKey.code);
                  setRedeemFeedback(null);
                }}
                className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/8 px-3 py-1.5 text-left text-[11px] text-cyan-800 hover:bg-cyan-500/15 dark:border-[#22D3EE]/30 dark:text-[#22D3EE]"
              >
                <span className="truncate font-mono font-semibold">
                  Pakai Key: {unusedReadyKey.code.slice(0, 12)}...
                </span>
                <span className="shrink-0 font-mono font-bold tabular-nums">
                  {unusedReadyKey.stakeAmount.toFixed(0)} BossX
                </span>
              </button>
            )}

            {redeemFeedback && (
              <p
                role="status"
                className={`mt-2.5 text-xs leading-relaxed ${
                  redeemFeedback.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {redeemFeedback.text}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="redeem-key-input" className="sr-only">
                Redeem Key
              </label>
              <input
                id="redeem-key-input"
                type="text"
                value={keyInput}
                disabled={hasReachedRedeemLimit}
                onChange={(e) => {
                  setKeyInput(e.target.value.toUpperCase());
                  if (redeemFeedback) setRedeemFeedback(null);
                }}
                placeholder={
                  hasReachedRedeemLimit
                    ? `MAKSIMAL ${MAX_ACCESS_KEYS} KEY TERPASANG`
                    : `MASUKKAN KEY #${redeemedCount + 1}`
                }
                autoComplete="off"
                className={`h-11 w-full rounded-xl border px-3.5 font-mono text-xs font-medium tracking-wider transition-colors duration-150 focus:outline-none ${
                  hasReachedRedeemLimit
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 placeholder:text-slate-400 dark:border-white/[0.06] dark:bg-[#070B13] dark:text-slate-600 dark:placeholder:text-slate-600'
                    : 'border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white dark:border-white/[0.1] dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#0D1526]'
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={hasReachedRedeemLimit}
              aria-disabled={hasReachedRedeemLimit}
              title={
                hasReachedRedeemLimit
                  ? `Batas maksimal ${MAX_ACCESS_KEYS} Access Key per akun sudah terpasang`
                  : undefined
              }
              className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 font-display text-xs font-bold transition-all duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
                hasReachedRedeemLimit
                  ? 'cursor-not-allowed border border-slate-300/80 bg-slate-200 text-slate-500 dark:border-white/[0.08] dark:bg-[#111829] dark:text-slate-500'
                  : 'bossx-btn-cyan'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>
                {hasReachedRedeemLimit
                  ? `Slot Penuh (${MAX_ACCESS_KEYS}/${MAX_ACCESS_KEYS})`
                  : redeemedCount > 0
                    ? `Redeem Key #${redeemedCount + 1}`
                    : 'Redeem Now'}
              </span>
            </button>

            <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
              Beli di menu{' '}
              <button
                type="button"
                onClick={() => onNavigate('accesskey')}
                className="font-semibold text-[#9A7426] hover:underline dark:text-[#E8C76A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
              >
                &ldquo;Access Key&rdquo;
              </button>
            </p>
          </form>
        </article>

        {/* 2. Active Validation */}
        <article className="bossx-surface-gold flex flex-col justify-between rounded-2xl p-4 sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
              <h2 className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Active Validation
              </h2>
              <span
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors duration-200 ${
                  isRunning
                    ? 'border-cyan-500/40 bg-cyan-500/12 text-cyan-700 dark:border-[#22D3EE]/35 dark:bg-[#22D3EE]/12 dark:text-[#22D3EE]'
                    : 'border-[#C9A24D]/35 bg-[#C9A24D]/10 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]'
                }`}
              >
                <RunningValidatorIcon isRunning={isRunning} />
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-emerald-600 dark:text-[#22C55E] tabular-nums whitespace-nowrap">
                {sessionReward.toFixed(8)} BossX
              </span>
              <span
                title="Sisa waktu menuju Auto-Stop pukul 06:00:00"
                className="font-mono text-sm font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums whitespace-nowrap"
              >
                {formatDuration(secondsUntilSixAm)}
              </span>
            </div>
          </div>

          <div className="my-auto flex items-center justify-center">
            <CipherWheel isRunning={isRunning} onToggle={onToggleRunning} />
          </div>
        </article>

        {/* 3. Reward Validasi */}
        <article className="bossx-surface flex flex-col justify-between rounded-2xl p-4 sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
              <h2 className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Reward Validasi
              </h2>
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-[#22C55E]/30 dark:bg-[#22C55E]/10 dark:text-[#22C55E]"
              >
                <Gift className="h-4.5 w-4.5" strokeWidth={2} />
              </span>
            </div>

            <div className="mt-6">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reward siap dicairkan ke wallet
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-emerald-600 dark:text-[#22C55E] tabular-nums sm:text-2xl break-all">
                {pendingReward.toFixed(8)}
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                BossX
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-3">
            <div className="bossx-well flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Auto-claim berikutnya
              </span>
              <span className="font-mono font-bold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
                {autoClaimSeconds}s
              </span>
            </div>

            <button
              type="button"
              onClick={onClaimToWallet}
              className="bossx-btn-gold flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 font-display text-xs font-bold transition-all duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A24D]"
            >
              <Wallet className="h-4 w-4" />
              <span>Claim to Wallet</span>
            </button>
          </div>
        </article>

        {/* 4. My Wallet Balance */}
        <article className="bossx-surface flex flex-col justify-between rounded-2xl p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <h2 className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              My Wallet Balance
            </h2>
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10 dark:text-[#22D3EE]"
            >
              <Wallet className="h-4.5 w-4.5" strokeWidth={2} />
            </span>
          </div>

          <div className="mt-4 flex flex-1 flex-col divide-y divide-slate-200/80 dark:divide-white/[0.07]">
            {/* USDT Asset Row */}
            <div className="flex flex-1 flex-col justify-between py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <CryptoAssetLogo asset="USDT" className="h-9 w-9" />
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    USDT
                  </span>
                </div>

                <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-[#10B981] whitespace-nowrap shrink-0">
                  TRC20 · BEP20
                </span>
              </div>

              <div className="mt-5 flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-2xl">
                  {usdtBalance.toFixed(2)}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  USDT
                </span>
              </div>
            </div>

            {/* BOSSX Asset Row */}
            <div className="flex flex-1 flex-col justify-between pt-4 pb-1">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <BossXLogoMark className="h-9 w-9" roundedClassName="rounded-full" />
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    BOSSX
                  </span>
                </div>

                <span className="font-mono text-[11px] font-semibold text-[#9A7426] dark:text-[#E8C76A] whitespace-nowrap shrink-0">
                  Internal Token
                </span>
              </div>

              <div className="mt-5 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-xl break-all">
                  {bossxBalance.toFixed(8)}
                </span>
                <span className="font-mono text-xs font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                  BossX
                </span>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Log Engine Masternode */}
      <EngineLogPanel
        logs={logs}
        onResetState={onResetState}
        onClearLogs={onClearLogs}
      />

      {/* Informasi Sistem BossX Validator */}
      <ValidatorInfoPanel
        accessKeys={accessKeys}
        isRunning={isRunning}
        hasActiveContract={hasAnyActiveContract || Boolean(activeKeyCode)}
        hasStarted={hasStarted}
        remainingSeconds={remainingSeconds}
        activeStakeAmount={activeStakeAmount}
        rewardPerSecond={rewardPerSecond}
      />
    </div>
  );
}
