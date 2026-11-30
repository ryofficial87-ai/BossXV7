import {ShieldCheck} from 'lucide-react';
import {memo} from 'react';
import {CONTRACT_DURATION_SECONDS} from '../utils/masternodeEngine';

interface ValidatorInfoPanelProps {
  isRunning: boolean;
  hasActiveContract: boolean;
  hasStarted: boolean;
  remainingSeconds: number;
  activeStakeAmount: number;
  rewardPerSecond: number;
}

function formatRemainingText(seconds: number, isRunning: boolean): string {
  const clamped = Math.max(0, Math.floor(seconds));
  if (clamped <= 0) {
    return '0 detik · Masa berlaku habis';
  }
  const approxDays = Math.floor(clamped / 86400);
  const stateNote = isRunning ? 'Berjalan · Node Aktif' : 'Tetap Berjalan · Node Off';
  return `${clamped.toLocaleString('id-ID')} detik (~${approxDays.toLocaleString('id-ID')} hari · ${stateNote})`;
}

export const ValidatorInfoPanel = memo(function ValidatorInfoPanel({
  isRunning,
  hasActiveContract,
  hasStarted,
  remainingSeconds,
  activeStakeAmount,
  rewardPerSecond,
}: ValidatorInfoPanelProps) {
  const clampedRemaining = hasStarted
    ? Math.max(0, Math.min(CONTRACT_DURATION_SECONDS, Math.floor(remainingSeconds)))
    : CONTRACT_DURATION_SECONDS;

  const remainingPercent = (clampedRemaining / CONTRACT_DURATION_SECONDS) * 100;

  const validityLabel = hasStarted
    ? formatRemainingText(remainingSeconds, isRunning)
    : `${CONTRACT_DURATION_SECONDS.toLocaleString('id-ID')} detik · Belum dimulai`;

  const nodeStatusLabel = isRunning
    ? 'Aktif (Running)'
    : hasActiveContract
      ? 'Siap / Off'
      : 'Non-Aktif';

  const nodeStatusSubtext = isRunning
    ? 'Terkunci s/d 06:00:00'
    : hasActiveContract
      ? 'Klik Power ON untuk validasi'
      : 'Redeem Access Key terlebih dahulu';

  const nodeStatusTone = isRunning
    ? 'text-emerald-600 dark:text-[#22C55E]'
    : hasActiveContract
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  const contractStatusTone = hasActiveContract
    ? 'text-emerald-600 dark:text-[#22C55E]'
    : 'text-rose-600 dark:text-rose-400';

  return (
    <section
      aria-label="Informasi Sistem BossX Validator"
      className="bossx-surface-gold rounded-2xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]"
          >
            <ShieldCheck className="h-5 w-5" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg">
              Informasi Sistem BossX Validator
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Ringkasan status node, progres kontrak aktif, jadwal validasi harian, dan ketentuan stake
            </p>
          </div>
        </div>

        {/* Unboxed Metadata Summary */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 sm:shrink-0">
          <span>
            Node:{' '}
            <strong className={`font-semibold ${nodeStatusTone}`}>
              {nodeStatusLabel}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Kontrak:{' '}
            <strong className={`font-semibold ${contractStatusTone}`}>
              {hasActiveContract ? 'Aktif' : 'Non-Aktif'}
            </strong>
          </span>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip (Hairline Divided) */}
      <div className="grid grid-cols-1 border-y border-slate-200/80 dark:border-white/[0.08] sm:grid-cols-2 xl:grid-cols-4">
        <div className="py-4 sm:pr-5 xl:py-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Status Node
          </p>
          <p className={`mt-1.5 font-display text-base font-bold ${nodeStatusTone}`}>
            {nodeStatusLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {nodeStatusSubtext}
          </p>
        </div>

        <div className="border-t border-slate-200/80 py-4 dark:border-white/[0.08] sm:border-t-0 sm:border-l sm:pl-5 xl:px-5 xl:py-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Status Kontrak
          </p>
          <p className={`mt-1.5 font-display text-base font-bold ${contractStatusTone}`}>
            {hasActiveContract ? 'Kontrak Aktif' : 'Belum Aktif'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Durasi total 40.000.000 detik
          </p>
        </div>

        <div className="border-t border-slate-200/80 py-4 dark:border-white/[0.08] sm:pr-5 xl:border-t-0 xl:border-l xl:px-5 xl:py-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Stake Aktif
          </p>
          <p className="mt-1.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {activeStakeAmount > 0
              ? `${activeStakeAmount.toFixed(2)} BossX`
              : '0.00 BossX'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Minimal 10 BossX via Access Key
          </p>
        </div>

        <div className="border-t border-slate-200/80 py-4 dark:border-white/[0.08] sm:border-l sm:pl-5 xl:border-t-0 xl:pl-5 xl:py-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Laju Reward Validasi
          </p>
          <p className="mt-1.5 font-mono text-base font-bold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
            {rewardPerSecond.toFixed(8)} BossX/dtk
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Skema hasil 15% per 30 hari
          </p>
        </div>
      </div>

      {/* Contract Validity Progress Track */}
      <div className="border-b border-slate-200/80 py-4 dark:border-white/[0.08]">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Masa Berlaku Validasi
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span
              className={`font-semibold ${
                clampedRemaining <= 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {validityLabel}
            </span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
              ·
            </span>
            <span className="font-mono font-semibold text-[#9A7426] dark:text-[#E8C76A]">
              {remainingPercent.toFixed(2)}% tersisa
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Persentase sisa masa berlaku kontrak"
          aria-valuenow={Number(remainingPercent.toFixed(2))}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-white/[0.07]"
        >
          <div
            className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${
              clampedRemaining <= 0
                ? 'bg-rose-500'
                : isRunning
                  ? 'bg-gradient-to-r from-[#C9A24D] via-[#E8C76A] to-emerald-400'
                  : 'bg-gradient-to-r from-[#C9A24D] to-[#E8C76A]'
            }`}
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, remainingPercent / 100))})`,
            }}
          />
        </div>
      </div>

      {/* 2-Column Technical & Economic Specification Matrix */}
      <div className="grid grid-cols-1 gap-x-10 pt-1 lg:grid-cols-2">
        <dl className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Auto Stop Harian
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums sm:text-right">
              Setiap hari pukul 06:00:00
            </dd>
          </div>

          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Jadwal Aktivasi Ulang
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums sm:text-right">
              Mulai pukul 06:00:01
            </dd>
          </div>

          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Auto Claim Cycle
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums sm:text-right">
              Setiap 60 detik (ke Reward Validasi)
            </dd>
          </div>
        </dl>

        <dl className="divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-white/[0.06] dark:border-white/[0.06] lg:border-t-0">
          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Minimal Stake
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums sm:text-right">
              10 BossX (via Access Key)
            </dd>
          </div>

          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Fee Generate Key
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums sm:text-right">
              1 BossX
            </dd>
          </div>

          <div className="flex flex-col items-start gap-0.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:text-sm">
            <dt className="text-slate-500 dark:text-slate-400">
              Claim Reward ke Wallet
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 sm:text-right">
              Tanpa minimal (kapan saja)
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
});
