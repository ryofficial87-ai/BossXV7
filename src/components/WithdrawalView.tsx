import {
  AlertTriangle,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  History,
  Info,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {type FormEvent, useMemo, useState} from 'react';
import type {DepositAsset, WithdrawalRecord} from '../types/masternode';
import {copyTextToClipboard} from '../utils/clipboard';
import {BossXLogoMark} from './BossXLogo';

interface WithdrawalViewProps {
  bossxBalance: number;
  usdtBalance: number;
  withdrawalHistory: WithdrawalRecord[];
  onWithdraw: (params: {
    asset: DepositAsset;
    network: 'TRC20' | 'BEP20';
    destinationAddress: string;
    amount: number;
  }) => {ok: boolean; message: string; record?: WithdrawalRecord};
  onGoToDeposit: () => void;
}

type NetworkOption = {
  id: 'TRC20' | 'BEP20';
  label: string;
  fee: number;
  minWithdraw: number;
};

const NETWORK_OPTIONS: Record<DepositAsset, readonly NetworkOption[]> = {
  BOSSX: [
    {
      id: 'TRC20',
      label: 'TRON (TRC20)',
      fee: 0.5,
      minWithdraw: 1,
    },
  ],
  USDT: [
    {
      id: 'TRC20',
      label: 'TRON (TRC20)',
      fee: 1,
      minWithdraw: 10,
    },
    {
      id: 'BEP20',
      label: 'BNB Smart Chain (BEP20)',
      fee: 0.5,
      minWithdraw: 10,
    },
  ],
};

function isValidNetworkAddress(
  address: string,
  network: 'TRC20' | 'BEP20'
): boolean {
  const trimmed = address.trim();
  if (network === 'TRC20') {
    return /^T[1-9A-HJ-NP-Za-km-z]{25,41}$/.test(trimmed);
  }
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
}

function truncateAddress(address: string): string {
  if (address.length <= 16) return address;
  return `${address.slice(0, 8)}...${address.slice(-6)}`;
}

export function WithdrawalView({
  bossxBalance,
  usdtBalance,
  withdrawalHistory,
  onWithdraw,
  onGoToDeposit,
}: WithdrawalViewProps) {
  const [selectedAsset, setSelectedAsset] = useState<DepositAsset>('BOSSX');
  const [selectedNetwork, setSelectedNetwork] = useState<'TRC20' | 'BEP20'>(
    'TRC20'
  );
  const [destinationAddress, setDestinationAddress] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const availableNetworks = NETWORK_OPTIONS[selectedAsset];
  const activeNetworkInfo =
    availableNetworks.find((n) => n.id === selectedNetwork) ??
    availableNetworks[0];

  const availableBalance =
    selectedAsset === 'BOSSX' ? bossxBalance : usdtBalance;

  const parsedAmount = Number.parseFloat(amountInput);
  const effectiveAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const netReceived = Math.max(0, effectiveAmount - activeNetworkInfo.fee);

  const handleSelectAsset = (asset: DepositAsset) => {
    setSelectedAsset(asset);
    setSelectedNetwork(NETWORK_OPTIONS[asset][0].id);
    setFeedback(null);
  };

  const handleSelectNetwork = (networkId: 'TRC20' | 'BEP20') => {
    setSelectedNetwork(networkId);
    setFeedback(null);
  };

  const handleMaxClick = () => {
    const decimals = selectedAsset === 'BOSSX' ? 8 : 2;
    const factor = 10 ** decimals;
    const rounded = Math.floor(availableBalance * factor) / factor;
    setAmountInput(rounded > 0 ? String(rounded) : '0');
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
    setFeedback(null);

    const trimmedAddress = destinationAddress.trim();
    if (!isValidNetworkAddress(trimmedAddress, activeNetworkInfo.id)) {
      setFeedback({
        type: 'error',
        text:
          activeNetworkInfo.id === 'TRC20'
            ? 'Alamat tujuan TRON (TRC20) tidak valid. Pastikan diawali huruf T (34 karakter).'
            : 'Alamat tujuan BNB Smart Chain (BEP20) tidak valid. Pastikan diawali 0x (42 karakter hex).',
      });
      return;
    }

    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount < activeNetworkInfo.minWithdraw
    ) {
      setFeedback({
        type: 'error',
        text: `Minimal penarikan adalah ${activeNetworkInfo.minWithdraw} ${selectedAsset}.`,
      });
      return;
    }

    if (parsedAmount <= activeNetworkInfo.fee) {
      setFeedback({
        type: 'error',
        text: `Nominal penarikan harus lebih besar dari biaya jaringan (${activeNetworkInfo.fee} ${selectedAsset}).`,
      });
      return;
    }

    if (parsedAmount > availableBalance) {
      setFeedback({
        type: 'error',
        text: `Saldo ${selectedAsset} tidak mencukupi.`,
      });
      return;
    }

    const result = onWithdraw({
      asset: selectedAsset,
      network: activeNetworkInfo.id,
      destinationAddress: trimmedAddress,
      amount: parsedAmount,
    });

    if (result.ok) {
      setFeedback({
        type: 'success',
        text: result.message,
      });
      setAmountInput('');
      setDestinationAddress('');
    } else {
      setFeedback({
        type: 'error',
        text: result.message,
      });
    }
  };

  const sortedHistory = useMemo(
    () => [...withdrawalHistory].sort((a, b) => b.createdAtMs - a.createdAtMs),
    [withdrawalHistory]
  );

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Page Header Banner */}
      <section
        aria-label="Header Withdrawal"
        className="bossx-surface-gold flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ArrowUpFromLine
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-xl">
              Withdrawal
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Tarik saldo BossX atau USDT dari dompet master access ke alamat wallet eksternal Anda
          </p>
        </div>

        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]"
        >
          <Wallet className="h-4 w-4" />
        </span>
      </section>

      {/* Wallet Balances Row */}
      <section
        aria-label="Ringkasan Saldo Tersedia"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <BossXLogoMark className="h-10 w-10" roundedClassName="rounded-full" />
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saldo Tersedia BOSSX
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-lg break-all">
                {bossxBalance.toFixed(8)}{' '}
                <span className="text-xs font-medium text-[#9A7426] dark:text-[#E8C76A]">
                  BossX
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToDeposit}
            className="shrink-0 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/10 px-3 py-2 font-display text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/35 dark:text-[#E8C76A] transition-colors whitespace-nowrap"
          >
            Deposit
          </button>
        </div>

        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/35 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
              ₮
            </span>
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saldo Tersedia USDT
              </p>
              <p className="mt-0.5 truncate font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-lg">
                {usdtBalance.toFixed(2)}{' '}
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  USDT
                </span>
              </p>
            </div>
          </div>

          <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            Tether USD
          </span>
        </div>
      </section>

      {/* Main Withdrawal Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Withdrawal Form */}
        <section
          aria-label="Form Withdrawal"
          className="bossx-surface rounded-2xl p-5 sm:p-6 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div>
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Penarikan Dana Eksternal
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pastikan alamat dan jaringan tujuan sesuai sebelum mengirim penarikan.
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/10 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:text-[#E8C76A]">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* Step 1: Asset Selection */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Pilih Aset Penarikan
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectAsset('BOSSX')}
                  aria-pressed={selectedAsset === 'BOSSX'}
                  className={`flex h-12 items-center justify-center gap-2.5 rounded-xl border px-4 text-xs font-semibold transition-colors ${
                    selectedAsset === 'BOSSX'
                      ? 'border-[#C9A24D] bg-[#C9A24D]/15 text-[#8A691E] dark:border-[#E2BC5E] dark:bg-[#E2BC5E]/15 dark:text-[#F3D78B]'
                      : 'border-slate-200/85 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <BossXLogoMark className="h-5 w-5" roundedClassName="rounded-full" />
                  <span>BOSSX</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectAsset('USDT')}
                  aria-pressed={selectedAsset === 'USDT'}
                  className={`flex h-12 items-center justify-center gap-2.5 rounded-xl border px-4 text-xs font-semibold transition-colors ${
                    selectedAsset === 'USDT'
                      ? 'border-emerald-600 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-200/85 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    ₮
                  </span>
                  <span>USDT</span>
                </button>
              </div>
            </div>

            {/* Step 2: Network Selection */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                2. Pilih Jaringan Tujuan
              </p>
              <div
                className={`grid gap-2.5 ${
                  availableNetworks.length > 1
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {availableNetworks.map((net) => {
                  const active = activeNetworkInfo.id === net.id;
                  return (
                    <button
                      key={net.id}
                      type="button"
                      onClick={() => handleSelectNetwork(net.id)}
                      aria-pressed={active}
                      className={`flex h-11 items-center justify-between rounded-xl border px-4 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-cyan-600/50 bg-cyan-500/10 text-cyan-800 dark:border-[#00E5FF]/50 dark:bg-[#00E5FF]/12 dark:text-[#22D3EE]'
                          : 'border-slate-200/85 bg-white text-slate-600 hover:border-slate-300 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span className="truncate">{net.label}</span>
                      <span className="font-mono text-[11px] opacity-90">
                        {net.id}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Destination Address */}
            <div>
              <label
                htmlFor="withdraw-address-input"
                className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                3. Alamat Wallet Tujuan ({activeNetworkInfo.label})
              </label>
              <input
                id="withdraw-address-input"
                type="text"
                maxLength={64}
                required
                value={destinationAddress}
                onChange={(e) => {
                  setDestinationAddress(e.target.value);
                  setFeedback(null);
                }}
                placeholder={
                  activeNetworkInfo.id === 'TRC20'
                    ? 'Masukkan alamat TRC20 (diawali T...)'
                    : 'Masukkan alamat BEP20 (diawali 0x...)'
                }
                className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 font-mono text-xs sm:text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
              />
            </div>

            {/* Step 4: Withdrawal Amount */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="withdraw-amount-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  4. Nominal Penarikan ({selectedAsset})
                </label>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Tersedia:{' '}
                  {selectedAsset === 'BOSSX'
                    ? availableBalance.toFixed(8)
                    : availableBalance.toFixed(2)}{' '}
                  {selectedAsset}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <input
                    id="withdraw-amount-input"
                    type="number"
                    step="any"
                    min={activeNetworkInfo.minWithdraw}
                    required
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setFeedback(null);
                    }}
                    placeholder={`Minimal ${activeNetworkInfo.minWithdraw} ${selectedAsset}`}
                    className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-16 pl-3.5 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                    {selectedAsset}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleMaxClick}
                  className="h-11 shrink-0 rounded-xl border border-cyan-600/35 bg-cyan-500/10 px-4 font-mono text-xs font-bold text-cyan-800 hover:bg-cyan-500/20 dark:border-[#00E5FF]/35 dark:text-[#22D3EE] transition-colors"
                >
                  MAX
                </button>
              </div>
            </div>

            {/* Fee & Net Summary */}
            <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 p-3.5 text-xs dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="text-slate-500 dark:text-slate-400">
                  Biaya Jaringan ({activeNetworkInfo.id})
                </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {activeNetworkInfo.fee} {selectedAsset}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/[0.06]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Estimasi Diterima
                </span>
                <span className="font-mono text-sm font-bold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                  {selectedAsset === 'BOSSX'
                    ? netReceived.toFixed(8)
                    : netReceived.toFixed(2)}{' '}
                  {selectedAsset}
                </span>
              </div>
            </div>

            {/* Important Note */}
            <div
              role="note"
              aria-label="Catatan Penting Withdrawal"
              className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 dark:border-amber-400/30 dark:bg-amber-400/10"
            >
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h4 className="font-display text-xs font-bold uppercase tracking-wide">
                  Catatan Penting Penarikan
                </h4>
              </div>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200/95">
                <li className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 font-bold">
                    •
                  </span>
                  <span>
                    Minimal penarikan: {activeNetworkInfo.minWithdraw}{' '}
                    {selectedAsset}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 font-bold">
                    •
                  </span>
                  <span>
                    Pastikan alamat wallet mendukung jaringan{' '}
                    {activeNetworkInfo.label}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 font-bold">
                    •
                  </span>
                  <span>
                    Transaksi yang sudah dikirim ke blockchain tidak dapat dibatalkan
                  </span>
                </li>
              </ul>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/35 dark:text-rose-300'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              className="bossx-btn-gold inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-display text-xs font-bold transition-all"
            >
              <ArrowUpFromLine className="h-4 w-4" />
              <span>Kirim Penarikan {selectedAsset}</span>
            </button>
          </form>
        </section>

        {/* Right: Withdrawal History */}
        <section
          aria-label="Riwayat Withdrawal"
          className="bossx-surface flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Riwayat Withdrawal
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
              {sortedHistory.length}
            </span>
          </div>

          {sortedHistory.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-500">
                <ArrowUpFromLine className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum Ada Riwayat Penarikan
              </p>
              <p className="mt-1 max-w-[250px] text-xs text-slate-500 dark:text-slate-400">
                Penarikan saldo BOSSX maupun USDT ke wallet eksternal Anda akan tercatat di sini.
              </p>
            </div>
          ) : (
            <ul className="mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
              {sortedHistory.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200/85 bg-slate-50/75 p-3.5 dark:border-[#1F2D45] dark:bg-[#0E1729]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                          item.asset === 'BOSSX'
                            ? 'bg-[#C9A24D]/15 text-[#8A691E] dark:text-[#E8C76A]'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {item.asset}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.network}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Terkirim</span>
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums break-all">
                      -
                      {item.asset === 'BOSSX'
                        ? item.amount.toFixed(8)
                        : item.amount.toFixed(2)}{' '}
                      {item.asset}
                    </p>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Bersih:{' '}
                      {item.asset === 'BOSSX'
                        ? item.netAmount.toFixed(8)
                        : item.netAmount.toFixed(2)}{' '}
                      (Fee {item.fee})
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="min-w-0 font-mono truncate">
                      Tujuan: {truncateAddress(item.destinationAddress)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(item.destinationAddress, `addr-${item.id}`)
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/[0.08]"
                    >
                      {copiedId === `addr-${item.id}` ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          <span>Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="min-w-0 font-mono truncate">TX: {item.txHash}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {item.createdAtText}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
