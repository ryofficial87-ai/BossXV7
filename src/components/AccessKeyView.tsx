import {
  Check,
  Copy,
  Info,
  KeyRound,
  List,
  Wand2,
} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import type {AccessKeyItem} from '../types/masternode';
import {copyTextToClipboard} from '../utils/clipboard';

interface AccessKeyViewProps {
  bossxBalance: number;
  accessKeys: AccessKeyItem[];
  onGenerateKey: (stakeAmount: number) => {
    ok: boolean;
    message: string;
    keyItem?: AccessKeyItem;
  };
  onGoToDashboard: () => void;
}

type AccessKeyTab = 'generate' | 'my-keys';

const TRANSACTION_FEE = 1;
const MIN_STAKE = 10;

export function AccessKeyView({
  bossxBalance,
  accessKeys,
  onGenerateKey,
  onGoToDashboard,
}: AccessKeyViewProps) {
  const [activeTab, setActiveTab] = useState<AccessKeyTab>('generate');
  const [stakeInput, setStakeInput] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    generatedCode?: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const hasReachedKeyLimit = accessKeys.length >= 1;
  const existingKey = accessKeys[0] ?? null;

  const parsedStake = Number.parseFloat(stakeInput);
  const effectiveStake =
    Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0;
  const totalDeducted = effectiveStake + TRANSACTION_FEE;

  const handleMaxClick = () => {
    if (hasReachedKeyLimit) return;
    const maxStake = Math.max(0, bossxBalance - TRANSACTION_FEE);
    const rounded = Math.floor(maxStake * 100) / 100;
    setStakeInput(rounded > 0 ? String(rounded) : '0');
    setFeedback(null);
  };

  const handleCopy = async (text: string, id: string) => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 2000);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasReachedKeyLimit) {
      setFeedback({
        type: 'error',
        text: 'Setiap akun hanya dapat membuat 1 Access Key.',
      });
      return;
    }

    if (!Number.isFinite(parsedStake) || parsedStake < MIN_STAKE) {
      setFeedback({
        type: 'error',
        text: `Minimal stake adalah ${MIN_STAKE} BossX.`,
      });
      return;
    }

    const result = onGenerateKey(parsedStake);
    if (result.ok) {
      setFeedback({
        type: 'success',
        text: result.message,
        generatedCode: result.keyItem?.code,
      });
      setStakeInput('');
    } else {
      setFeedback({
        type: 'error',
        text: result.message,
      });
    }
  };

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Page Header Banner */}
      <section
        aria-label="Header Access Key"
        className="bossx-surface-gold flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <KeyRound
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-xl">
              Access Key
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Generate dan kelola Access Key untuk aktivasi node validator
          </p>
        </div>

        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]"
        >
          <KeyRound className="h-4 w-4" />
        </span>
      </section>

      {/* Sub-Tabs Navigation */}
      <div
        role="tablist"
        aria-label="Menu Access Key"
        className="flex flex-wrap items-center gap-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'generate'}
          onClick={() => setActiveTab('generate')}
          className={`flex h-10 items-center gap-2 rounded-xl border px-4 py-2 font-display text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
            activeTab === 'generate'
              ? 'bossx-btn-cyan border-transparent'
              : 'bossx-surface text-slate-600 hover:border-[#C9A24D]/45 hover:text-slate-900 dark:text-slate-300 dark:hover:border-[#E2BC5E]/40 dark:hover:text-white'
          }`}
        >
          <Wand2 className="h-3.5 w-3.5" />
          <span>Generate</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my-keys'}
          onClick={() => setActiveTab('my-keys')}
          className={`flex h-10 items-center gap-2 rounded-xl border px-4 py-2 font-display text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
            activeTab === 'my-keys'
              ? 'bossx-btn-cyan border-transparent'
              : 'bossx-surface text-slate-600 hover:border-[#C9A24D]/45 hover:text-slate-900 dark:text-slate-300 dark:hover:border-[#E2BC5E]/40 dark:hover:text-white'
          }`}
        >
          <List className="h-3.5 w-3.5" />
          <span>My Keys</span>
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
              activeTab === 'my-keys'
                ? 'bg-white/20 text-white dark:bg-slate-950/15 dark:text-slate-950'
                : 'bg-[#C9A24D]/15 text-[#8A691E] dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]'
            }`}
          >
            {accessKeys.length}
          </span>
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'generate' ? (
        <section
          role="tabpanel"
          aria-label="Generate Access Key"
          className="bossx-surface rounded-2xl p-5 sm:p-6"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <Wand2
              className="h-4 w-4 shrink-0 text-cyan-700 dark:text-[#22D3EE]"
              strokeWidth={2}
            />
            <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Generate Access Key
            </h3>
          </div>

          {hasReachedKeyLimit && existingKey && (
            <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
              <p className="font-semibold">
                Batas 1 Akun 1 Access Key telah digunakan.
              </p>
              <p className="mt-1 text-amber-800/90 dark:text-amber-200/80">
                {existingKey.status === 'unused'
                  ? 'Salin kode Access Key Anda di bawah lalu tukarkan pada menu Dashboard.'
                  : 'Access Key Anda sudah di-redeem pada Dashboard.'}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-white/80 px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#070E1C]">
                <span className="font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-slate-100 tabular-nums break-all">
                  {existingKey.code}
                </span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {existingKey.status === 'unused' && (
                    <button
                      type="button"
                      onClick={() => handleCopy(existingKey.code, 'limit-banner-key')}
                      className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1]"
                    >
                      {copiedId === 'limit-banner-key' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onGoToDashboard}
                    className="flex h-8 items-center rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF]"
                  >
                    Ke Dashboard
                  </button>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* Stake Amount Input */}
            <div>
              <label
                htmlFor="stake-amount-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Jumlah BossX untuk Stake:
              </label>
              <div className="relative mt-2">
                <input
                  id="stake-amount-input"
                  type="number"
                  min={MIN_STAKE}
                  step="any"
                  disabled={hasReachedKeyLimit}
                  value={stakeInput}
                  onChange={(e) => {
                    setStakeInput(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder={
                    hasReachedKeyLimit
                      ? 'Batas 1 akun 1 key tercapai'
                      : 'Minimal 10 BossX'
                  }
                  className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pr-20 pl-4 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#25334D] dark:bg-[#0E172A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38] tabular-nums transition-colors duration-150"
                />
                <button
                  type="button"
                  disabled={hasReachedKeyLimit}
                  onClick={handleMaxClick}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg border border-cyan-600/30 bg-cyan-600/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-700 hover:bg-cyan-600/20 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#22D3EE]/30 dark:bg-[#0E2439] dark:text-[#22D3EE] dark:hover:bg-[#13314D] transition-colors duration-150"
                >
                  MAX
                </button>
              </div>
            </div>

            {/* Information Box */}
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-50/60 p-4 dark:border-[#1E3A5F] dark:bg-[#091628]">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-[#22D3EE]">
                <Info className="h-4 w-4 shrink-0" />
                <span>Informasi</span>
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Minimal stake:
                  </span>{' '}
                  10 BossX
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Fee transaksi:
                  </span>{' '}
                  1 BossX (dipotong otomatis)
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Batas kepemilikan:
                  </span>{' '}
                  1 akun maksimal 1 kali pembelian Access Key
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Format:
                  </span>{' '}
                  25 karakter (huruf + angka)
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Status:
                  </span>{' '}
                  One-time use (hangus setelah redeem)
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Cara pakai:
                  </span>{' '}
                  Copy kode → paste di Dashboard → Redeem → Klik Power ON
                </li>
              </ul>
            </div>

            {/* Cost Summary Rows */}
            <dl className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs sm:text-sm">
                <dt className="text-slate-500 dark:text-slate-400">Jumlah Stake:</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {effectiveStake.toFixed(2)} BossX
                </dd>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs sm:text-sm">
                <dt className="text-slate-500 dark:text-slate-400">Fee:</dt>
                <dd className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  {TRANSACTION_FEE.toFixed(2)} BossX
                </dd>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs sm:text-sm">
                <dt className="text-slate-500 dark:text-slate-400">Total Terpotong:</dt>
                <dd className="font-mono font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
                  {totalDeducted.toFixed(2)} BossX
                </dd>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs sm:text-sm">
                <dt className="text-slate-500 dark:text-slate-400">Saldo saat ini:</dt>
                <dd className="font-mono font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
                  {bossxBalance.toFixed(8)} BossX
                </dd>
              </div>
            </dl>

            {/* Feedback Banner */}
            {feedback && !hasReachedKeyLimit && (
              <div
                role="status"
                className={`rounded-xl border p-4 text-xs ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200'
                }`}
              >
                <p className="font-medium">{feedback.text}</p>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={hasReachedKeyLimit}
              className="bossx-btn-cyan flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF]"
            >
              <Wand2 className="h-4 w-4" />
              <span>
                {hasReachedKeyLimit
                  ? 'Batas 1 Akun 1 Access Key Tercapai'
                  : 'Generate Access Key'}
              </span>
            </button>
          </form>
        </section>
      ) : (
        /* Tab 2: My Keys */
        <section
          role="tabpanel"
          aria-label="Daftar Access Key Saya"
          className="bossx-surface rounded-2xl p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-white/[0.06]">
            <div>
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Daftar Access Key Anda
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Setiap akun memiliki 1 Access Key aktif untuk ditukarkan di Dashboard.
              </p>
            </div>

            {!hasReachedKeyLimit && (
              <button
                type="button"
                onClick={() => setActiveTab('generate')}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF] transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Buat Key</span>
              </button>
            )}
          </div>

          {accessKeys.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center px-4 py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-white/[0.08] dark:bg-[#0E172A] dark:text-slate-500">
                <KeyRound className="h-5 w-5" />
              </div>
              <p className="mt-4 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Belum ada Access Key
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Buat Access Key Anda dengan minimal stake 10 BossX pada tab Generate.
              </p>
            </div>
          ) : (
            <div className="mt-4">
              {/* Mobile Cards */}
              <ul className="space-y-3 md:hidden">
                {accessKeys.map((item) => {
                  const isUsed = item.status === 'redeemed';
                  return (
                    <li
                      key={item.id}
                      className="bossx-well rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-[#22C55E] tabular-nums">
                          Stake: {item.stakeAmount.toFixed(2)} BossX
                        </span>
                        {isUsed ? (
                          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                            Hangus (Sudah Redeem)
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-[#22C55E]">
                            Aktif · Siap Pakai
                          </span>
                        )}
                      </div>

                      <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-slate-900 dark:border-white/[0.08] dark:bg-[#070E1C] dark:text-slate-100 break-all">
                        {item.code}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.createdAt}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(item.code, item.id)}
                            disabled={isUsed}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#25334D] dark:bg-[#0E172A] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                          >
                            {copiedId === item.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          {!isUsed && (
                            <button
                              type="button"
                              onClick={onGoToDashboard}
                              className="inline-flex h-8 items-center rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF]"
                            >
                              Redeem
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Kode Access Key</th>
                      <th className="px-4 py-2.5 font-medium text-right">Stake</th>
                      <th className="px-4 py-2.5 font-medium">Dibuat</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="py-2.5 pl-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.05]">
                    {accessKeys.map((item) => {
                      const isUsed = item.status === 'redeemed';
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/75 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                            {item.code}
                          </td>
                          <td className="px-4 py-3 font-mono font-medium text-emerald-700 dark:text-[#22C55E] tabular-nums text-right whitespace-nowrap">
                            {item.stakeAmount.toFixed(2)} BossX
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {item.createdAt}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {isUsed ? (
                              <span className="font-medium text-slate-400 dark:text-slate-500">
                                Hangus (Sudah Redeem)
                              </span>
                            ) : (
                              <span className="font-medium text-emerald-600 dark:text-[#22C55E]">
                                Aktif · Siap Pakai
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopy(item.code, item.id)}
                                disabled={isUsed}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#25334D] dark:bg-[#0E172A] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                              >
                                {copiedId === item.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                    <span>Tersalin</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>

                              {!isUsed && (
                                <button
                                  type="button"
                                  onClick={onGoToDashboard}
                                  className="inline-flex h-8 items-center rounded-lg bg-cyan-600 px-2.5 text-xs font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF]"
                                >
                                  Redeem
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
