import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Copy,
  History,
  QrCode,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import QRCode from 'qrcode';
import {useMemo, useState} from 'react';
import type {DepositAsset, DepositRecord} from '../types/masternode';
import {copyTextToClipboard} from '../utils/clipboard';
import {BossXLogoMark} from './BossXLogo';

interface DepositViewProps {
  validatorUid: string;
  bossxBalance: number;
  usdtBalance: number;
  depositHistory: DepositRecord[];
  onGoToAccessKey: () => void;
}

type NetworkOption = {
  id: 'TRC20' | 'BEP20';
  label: string;
  shortTag: string;
  noteNetworkLabel: string;
  contractHint: string | null;
};

const NETWORK_OPTIONS: Record<DepositAsset, readonly NetworkOption[]> = {
  BOSSX: [
    {
      id: 'TRC20',
      label: 'TRX · Tron (TRC20)',
      shortTag: 'TRC20',
      noteNetworkLabel: 'TRX Tron (TRC20)',
      contractHint: null,
    },
  ],
  USDT: [
    {
      id: 'TRC20',
      label: 'TRX · Tron (TRC20)',
      shortTag: 'TRC20',
      noteNetworkLabel: 'TRX Tron (TRC20)',
      contractHint: '***jLj6t',
    },
    {
      id: 'BEP20',
      label: 'BSC · BNB Smart Chain (BEP20)',
      shortTag: 'BEP20',
      noteNetworkLabel: 'BSC BNB Smart Chain (BEP20)',
      contractHint: '***97955',
    },
  ],
};

const USDT_ADDRESSES: Record<'TRC20' | 'BEP20', string> = {
  TRC20: 'TPqBCb4EtShYXZKdtLygHvHrearLyfCR8M',
  BEP20: '0x208d18c563ff4ad4afd3ef1a2a0151e9b46fbffe',
};

function getDepositAddress(
  validatorUid: string,
  asset: DepositAsset,
  network: 'TRC20' | 'BEP20'
): string {
  if (asset === 'USDT') {
    return USDT_ADDRESSES[network];
  }
  const cleanUid =
    validatorUid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || '001X';
  return `TBX${cleanUid}8K4M2P7Q9V6R5N3W1Z4A`;
}

function DepositQrCode({
  value,
  asset,
  networkLabel,
}: {
  value: string;
  asset: DepositAsset;
  networkLabel: string;
}) {
  const {size, pathData} = useMemo(() => {
    const qr = QRCode.create(value, {errorCorrectionLevel: 'H'});
    const dim = qr.modules.size;
    let d = '';
    for (let r = 0; r < dim; r += 1) {
      for (let c = 0; c < dim; c += 1) {
        if (qr.modules.get(r, c)) {
          d += `M${c},${r}h1v1h-1z`;
        }
      }
    }
    return {size: dim, pathData: d};
  }, [value]);

  return (
    <div className="relative inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <svg
        role="img"
        aria-label={`QR Code Deposit ${asset} jaringan ${networkLabel}`}
        viewBox={`-1 -1 ${size + 2} ${size + 2}`}
        className="h-44 w-44 sm:h-48 sm:w-48"
        shapeRendering="crispEdges"
      >
        <rect
          x={-1}
          y={-1}
          width={size + 2}
          height={size + 2}
          fill="#FFFFFF"
        />
        <path d={pathData} fill="#0F172A" />
      </svg>

      {/* Center Emblem inside Error-Correction H safe zone */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute flex h-10 w-10 items-center justify-center rounded-xl border-2 border-white bg-white shadow-xs"
      >
        {asset === 'USDT' ? (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#26A17B] font-mono text-base font-extrabold text-white">
            ₮
          </span>
        ) : (
          <BossXLogoMark className="h-8 w-8" roundedClassName="rounded-lg" />
        )}
      </div>
    </div>
  );
}

export function DepositView({
  validatorUid,
  bossxBalance,
  usdtBalance,
  depositHistory,
  onGoToAccessKey,
}: DepositViewProps) {
  const [selectedAsset, setSelectedAsset] = useState<DepositAsset>('USDT');
  const [selectedNetwork, setSelectedNetwork] = useState<'TRC20' | 'BEP20'>('TRC20');
  const [copied, setCopied] = useState(false);

  const availableNetworks = NETWORK_OPTIONS[selectedAsset];
  const activeNetworkInfo =
    availableNetworks.find((n) => n.id === selectedNetwork) ??
    availableNetworks[0];

  const depositAddress = useMemo(
    () => getDepositAddress(validatorUid, selectedAsset, activeNetworkInfo.id),
    [activeNetworkInfo.id, selectedAsset, validatorUid]
  );

  const notes = useMemo(() => {
    const minDeposit = selectedAsset === 'USDT' ? '10 USDT' : '1 BOSSX';
    return [
      `Hanya kirim ${selectedAsset} ke alamat ini melalui jaringan ${activeNetworkInfo.noteNetworkLabel}`,
      'Mengirim aset melalui jaringan yang berbeda (misalnya mengirim BEP20 ke alamat TRC20 atau sebaliknya) dapat menyebabkan aset hilang permanen',
      `Minimal deposit: ${minDeposit}`,
      'Deposit akan dikonfirmasi setelah 1 konfirmasi network',
    ];
  }, [activeNetworkInfo.noteNetworkLabel, selectedAsset]);

  const handleSelectAsset = (asset: DepositAsset) => {
    setSelectedAsset(asset);
    setSelectedNetwork(NETWORK_OPTIONS[asset][0].id);
    setCopied(false);
  };

  const handleSelectNetwork = (networkId: 'TRC20' | 'BEP20') => {
    setSelectedNetwork(networkId);
    setCopied(false);
  };

  const handleCopyAddress = async () => {
    const ok = await copyTextToClipboard(depositAddress);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const sortedHistory = useMemo(
    () => [...depositHistory].sort((a, b) => b.createdAtMs - a.createdAtMs),
    [depositHistory]
  );

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Page Header Banner */}
      <section
        aria-label="Header Deposit"
        className="bossx-surface-gold flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ArrowDownToLine
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-xl">
              Deposit
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Kirim aset BossX atau USDT dari wallet eksternal ke alamat deposit resmi akun Anda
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
        aria-label="Ringkasan Saldo Dompet"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <BossXLogoMark className="h-10 w-10" roundedClassName="rounded-full" />
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saldo Wallet BOSSX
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
            onClick={onGoToAccessKey}
            className="shrink-0 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/10 px-3 py-2 font-display text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/35 dark:text-[#E8C76A] transition-colors whitespace-nowrap"
          >
            Beli Access Key
          </button>
        </div>

        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/35 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
              ₮
            </span>
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saldo Wallet USDT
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

      {/* Main Deposit Grid: Address & Notes + History */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Deposit Address & Important Notes */}
        <section
          aria-label="Alamat Deposit dan Catatan Penting"
          className="bossx-surface rounded-2xl p-5 sm:p-6 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div>
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Alamat Deposit Dompet Validator
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pilih aset yang ingin Anda terima dari transfer eksternal.
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/10 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:text-[#E8C76A]">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>

          <div className="mt-5 space-y-5">
            {/* Step 1: Asset Selection */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Pilih Aset Deposit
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
                2. Jaringan Deposit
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
                        {net.shortTag}
                      </span>
                    </button>
                  );
                })}
              </div>
              {activeNetworkInfo.contractHint && (
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Contract Information:{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {activeNetworkInfo.contractHint}
                  </span>
                </p>
              )}
            </div>

            {/* Step 3: QR Barcode & Deposit Wallet Address */}
            <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 p-4 sm:p-5 dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#9A7426] dark:text-[#E8C76A]" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Barcode &amp; Alamat Deposit {selectedAsset} (
                    {activeNetworkInfo.label})
                  </span>
                </div>
                <span className="rounded-md border border-cyan-600/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-800 dark:border-[#00E5FF]/40 dark:bg-[#00E5FF]/12 dark:text-[#22D3EE]">
                  Jaringan: {activeNetworkInfo.shortTag}
                </span>
              </div>

              <div className="mt-4 flex flex-col items-center">
                <DepositQrCode
                  value={depositAddress}
                  asset={selectedAsset}
                  networkLabel={activeNetworkInfo.label}
                />
                <p className="mt-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Scan QR di atas dengan wallet eksternal melalui jaringan{' '}
                  <strong className="font-semibold text-slate-700 dark:text-slate-200">
                    {activeNetworkInfo.label}
                  </strong>
                </p>
              </div>

              <div className="mt-4 border-t border-slate-200/80 pt-3.5 dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Deposit Address ({activeNetworkInfo.shortTag})
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-slate-100 dark:hover:bg-white/[0.12] transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Alamat</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-2 rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:border-white/[0.07] dark:bg-[#070E1C] dark:text-slate-100 break-all select-all">
                  {depositAddress.length > 14 ? (
                    <>
                      <span className="text-[#9A7426] dark:text-[#E8C76A]">
                        {depositAddress.slice(0, 6)}
                      </span>
                      <span>{depositAddress.slice(6, -6)}</span>
                      <span className="text-[#9A7426] dark:text-[#E8C76A]">
                        {depositAddress.slice(-6)}
                      </span>
                    </>
                  ) : (
                    depositAddress
                  )}
                </p>
              </div>
            </div>

            {/* Important Notes */}
            <div
              role="note"
              aria-label={`Catatan Penting Deposit ${selectedAsset}`}
              className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 dark:border-amber-400/30 dark:bg-amber-400/10"
            >
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h4 className="font-display text-xs font-bold uppercase tracking-wide">
                  Catatan Penting ({selectedAsset})
                </h4>
              </div>

              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200/95">
                {notes.map((note) => (
                  <li key={note} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-0.5 font-bold">
                      •
                    </span>
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Right: Deposit History */}
        <section
          aria-label="Riwayat Deposit"
          className="bossx-surface flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Riwayat Deposit Masuk
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
              {sortedHistory.length}
            </span>
          </div>

          {sortedHistory.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-500">
                <ArrowDownToLine className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum Ada Deposit Masuk
              </p>
              <p className="mt-1 max-w-[250px] text-xs text-slate-500 dark:text-slate-400">
                Setoran {selectedAsset} melalui jaringan {activeNetworkInfo.label} akan muncul otomatis setelah 1 konfirmasi network.
              </p>
            </div>
          ) : (
            <ul className="mt-4 max-h-[430px] space-y-3 overflow-y-auto pr-1">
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
                      <span>Terkonfirmasi</span>
                    </span>
                  </div>

                  <p className="mt-2 font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums break-all">
                    +{item.asset === 'BOSSX' ? item.amount.toFixed(8) : item.amount.toFixed(2)}{' '}
                    {item.asset}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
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
