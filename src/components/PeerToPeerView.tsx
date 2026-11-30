import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  AtSign,
  Check,
  CheckCircle2,
  Clock,
  History,
  Info,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import {type FormEvent, useMemo, useState} from 'react';
import type {
  P2PTransferRecord,
  ValidatorDirectoryProfile,
} from '../types/masternode';
import {copyTextToClipboard} from '../utils/clipboard';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';
import {BossXLogoMark} from './BossXLogo';

interface PeerToPeerViewProps {
  currentUid: string;
  myValidatorUid: string;
  bossxBalance: number;
  transfers: P2PTransferRecord[];
  onLookupRecipient: (rawHandle: string) => Promise<{
    ok: boolean;
    message?: string;
    recipient?: ValidatorDirectoryProfile;
  }>;
  onSendTransfer: (params: {
    recipientHandle: string;
    amount: number;
    note: string;
  }) => Promise<{ok: boolean; message: string}>;
}

type HistoryFilter = 'all' | 'sent' | 'received';

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PeerToPeerView({
  currentUid,
  myValidatorUid,
  bossxBalance,
  transfers,
  onLookupRecipient,
  onSendTransfer,
}: PeerToPeerViewProps) {
  const [recipientInput, setRecipientInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [copiedHandle, setCopiedHandle] = useState(false);

  const [isLookingUp, setIsLookingUp] = useState(false);
  const [verifiedRecipient, setVerifiedRecipient] =
    useState<ValidatorDirectoryProfile | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [isSending, setIsSending] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const parsedAmount = Number.parseFloat(amountInput);
  const effectiveAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  const myHandleFormatted = `@${myValidatorUid.toLowerCase()}`;

  const handleCopyMyHandle = async () => {
    const ok = await copyTextToClipboard(myHandleFormatted);
    if (!ok) return;
    setCopiedHandle(true);
    window.setTimeout(() => setCopiedHandle(false), 2000);
  };

  const handleCheckRecipient = async () => {
    setLookupError(null);
    setSubmitFeedback(null);
    const cleaned = normalizeHandle(recipientInput);

    if (!cleaned) {
      setVerifiedRecipient(null);
      setLookupError('Masukkan @uid penerima terlebih dahulu (contoh: @001x).');
      return;
    }

    if (cleaned === myValidatorUid.toLowerCase()) {
      setVerifiedRecipient(null);
      setLookupError('Tidak dapat mengirim transfer P2P ke @uid milik sendiri.');
      return;
    }

    setIsLookingUp(true);
    try {
      const res = await onLookupRecipient(cleaned);
      if (res.ok && res.recipient) {
        setVerifiedRecipient(res.recipient);
        setLookupError(null);
      } else {
        setVerifiedRecipient(null);
        setLookupError(
          res.message ?? `Akun dengan @${cleaned} tidak ditemukan.`
        );
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleMaxClick = () => {
    const rounded = Math.floor(bossxBalance * 1e8) / 1e8;
    setAmountInput(rounded > 0 ? String(rounded) : '0');
    setSubmitFeedback(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitFeedback(null);
    setLookupError(null);

    const cleanedHandle = normalizeHandle(recipientInput);
    if (!cleanedHandle) {
      setLookupError('Masukkan @uid tujuan penerima BossX.');
      return;
    }

    if (cleanedHandle === myValidatorUid.toLowerCase()) {
      setLookupError('Tidak dapat mengirim transfer P2P ke @uid milik sendiri.');
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount < 0.01) {
      setSubmitFeedback({
        type: 'error',
        text: 'Minimal transfer P2P adalah 0.01 BossX.',
      });
      return;
    }

    if (parsedAmount > bossxBalance) {
      setSubmitFeedback({
        type: 'error',
        text: 'Saldo BossX Anda tidak mencukupi untuk transfer ini.',
      });
      return;
    }

    setIsSending(true);
    try {
      const result = await onSendTransfer({
        recipientHandle: cleanedHandle,
        amount: parsedAmount,
        note: noteInput.trim().slice(0, 140),
      });

      if (result.ok) {
        setSubmitFeedback({
          type: 'success',
          text: result.message,
        });
        setAmountInput('');
        setNoteInput('');
      } else {
        setSubmitFeedback({
          type: 'error',
          text: result.message,
        });
      }
    } finally {
      setIsSending(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    const sorted = [...transfers].sort((a, b) => b.createdAtMs - a.createdAtMs);
    if (historyFilter === 'sent') {
      return sorted.filter((item) => item.senderUid === currentUid);
    }
    if (historyFilter === 'received') {
      return sorted.filter((item) => item.recipientUid === currentUid);
    }
    return sorted;
  }, [currentUid, historyFilter, transfers]);

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Page Header Banner */}
      <section
        aria-label="Header Peer to Peer"
        className="bossx-surface-gold flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-xl">
              Peer to Peer (P2P) BossX
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Transfer token BossX antar pengguna ekosistem secara langsung menggunakan @uid · bebas biaya jaringan
          </p>
        </div>

        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]"
        >
          <AtSign className="h-4 w-4" />
        </span>
      </section>

      {/* Top Account & Balance Row */}
      <section
        aria-label="Identitas @uid dan Saldo BossX"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        {/* My @uid Card */}
        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cyan-500/35 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-700 dark:border-[#22D3EE]/35 dark:text-[#22D3EE]">
              @
            </span>
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Alamat @uid Penerima Anda
              </p>
              <p className="mt-0.5 truncate font-mono text-base font-bold text-cyan-700 dark:text-[#22D3EE] sm:text-lg">
                {myHandleFormatted}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyMyHandle}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 font-display text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1] transition-colors whitespace-nowrap"
          >
            {copiedHandle ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                <span>Disalin</span>
              </>
            ) : (
              <span>Salin @uid</span>
            )}
          </button>
        </div>

        {/* Available BOSSX Balance */}
        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex min-w-0 items-center gap-3">
            <BossXLogoMark className="h-10 w-10" roundedClassName="rounded-full" />
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saldo BOSSX Tersedia
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums sm:text-lg break-all">
                {bossxBalance.toFixed(8)}{' '}
                <span className="text-xs font-medium text-[#9A7426] dark:text-[#E8C76A]">
                  BossX
                </span>
              </p>
            </div>
          </div>

          <span className="shrink-0 font-mono text-xs font-semibold text-[#9A7426] dark:text-[#E8C76A] whitespace-nowrap">
            Khusus BOSSX
          </span>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: P2P Transfer Form */}
        <section
          aria-label="Form Transfer Peer to Peer BossX"
          className="bossx-surface rounded-2xl p-5 sm:p-6 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div>
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Kirim BossX via @uid
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Masukkan @uid pengguna BossX tujuan lalu konfirmasi nominal kirim.
              </p>
            </div>
            <BossXLogoMark className="h-9 w-9" roundedClassName="rounded-xl" />
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* Step 1: Recipient @uid */}
            <div>
              <label
                htmlFor="p2p-recipient-input"
                className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                1. @uid Tujuan Penerima
              </label>
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <div className="relative min-w-0 flex-1">
                  <AtSign
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  />
                  <input
                    id="p2p-recipient-input"
                    type="text"
                    maxLength={25}
                    required
                    value={recipientInput}
                    onChange={(e) => {
                      setRecipientInput(e.target.value);
                      setVerifiedRecipient(null);
                      setLookupError(null);
                      setSubmitFeedback(null);
                    }}
                    placeholder="Contoh: 001x atau @001x"
                    className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-3.5 pl-9 font-mono text-xs sm:text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleCheckRecipient()}
                  disabled={isLookingUp}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-600/35 bg-cyan-500/10 px-4 text-xs font-semibold text-cyan-800 hover:bg-cyan-500/20 disabled:opacity-50 dark:border-[#00E5FF]/35 dark:text-[#22D3EE] transition-colors whitespace-nowrap"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>{isLookingUp ? 'Mencari...' : 'Cek @uid'}</span>
                </button>
              </div>

              {lookupError && (
                <p
                  role="alert"
                  className="mt-2 flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                >
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  <span>{lookupError}</span>
                </p>
              )}

              {verifiedRecipient && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 dark:border-emerald-400/30">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {sanitizeHttpUrl(verifiedRecipient.photoURL) ? (
                      <img
                        src={sanitizeHttpUrl(verifiedRecipient.photoURL)}
                        alt={verifiedRecipient.displayName}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 shrink-0 rounded-lg object-cover border border-emerald-500/40"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/20 font-display text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        {getInitials(verifiedRecipient.displayName)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {verifiedRecipient.displayName}
                      </p>
                      <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                        @{verifiedRecipient.validatorUid}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Terverifikasi</span>
                  </span>
                </div>
              )}
            </div>

            {/* Step 2: Nominal BossX */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="p2p-amount-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  2. Nominal Kirim (BOSSX)
                </label>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Tersedia: {bossxBalance.toFixed(8)} BossX
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <input
                    id="p2p-amount-input"
                    type="number"
                    step="any"
                    min={0.01}
                    required
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setSubmitFeedback(null);
                    }}
                    placeholder="Minimal 0.01 BossX"
                    className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-16 pl-3.5 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-mono text-xs font-bold text-[#9A7426] dark:text-[#E8C76A]">
                    BOSSX
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleMaxClick}
                  className="h-11 shrink-0 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/10 px-4 font-mono text-xs font-bold text-[#8A691E] hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/35 dark:text-[#E8C76A] transition-colors"
                >
                  MAX
                </button>
              </div>
            </div>

            {/* Step 3: Optional Note */}
            <div>
              <label
                htmlFor="p2p-note-input"
                className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                3. Catatan Transfer (Opsional)
              </label>
              <input
                id="p2p-note-input"
                type="text"
                maxLength={140}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Contoh: Pembayaran komunitas / kiriman BossX"
                className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
              />
            </div>

            {/* Summary */}
            <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 p-3.5 text-xs dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="text-slate-500 dark:text-slate-400">
                  Biaya Transfer P2P Internal
                </span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-[#22C55E]">
                  0.00000000 BossX (Gratis)
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/[0.06]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Diterima Penerima
                </span>
                <span className="font-mono text-sm font-bold text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                  {effectiveAmount.toFixed(8)} BossX
                </span>
              </div>
            </div>

            {submitFeedback && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${
                  submitFeedback.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/35 dark:text-rose-300'
                }`}
              >
                {submitFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{submitFeedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSending}
              className="bossx-btn-gold inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-display text-xs font-bold disabled:opacity-60 transition-all whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              <span>
                {isSending
                  ? 'Mengirim BossX...'
                  : 'Kirim Transfer BossX P2P'}
              </span>
            </button>
          </form>
        </section>

        {/* Right: P2P Transfer History */}
        <section
          aria-label="Riwayat Transfer Peer to Peer"
          className="bossx-surface flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-4 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Riwayat Transfer P2P
              </h3>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0E1729]">
              {(
                [
                  {id: 'all', label: 'Semua'},
                  {id: 'sent', label: 'Keluar'},
                  {id: 'received', label: 'Masuk'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    historyFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#192642] dark:text-[#E8C76A]'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTransfers.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-500">
                <ArrowLeftRight className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum Ada Transaksi P2P
              </p>
              <p className="mt-1 max-w-[260px] text-xs text-slate-500 dark:text-slate-400">
                Pengiriman atau penerimaan BossX antar akun melalui @uid akan tampil di sini secara real-time.
              </p>
            </div>
          ) : (
            <ul className="mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
              {filteredTransfers.map((item) => {
                const isOutgoing = item.senderUid === currentUid;
                const counterpartyHandle = isOutgoing
                  ? `@${item.recipientValidatorUid}`
                  : `@${item.senderValidatorUid}`;
                const counterpartyName = isOutgoing
                  ? item.recipientDisplayName
                  : item.senderDisplayName;

                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-slate-200/85 bg-slate-50/75 p-3.5 dark:border-[#1F2D45] dark:bg-[#0E1729]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
                        {isOutgoing ? (
                          <ArrowUpRight
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                          />
                        ) : (
                          <ArrowDownLeft
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#22C55E]"
                          />
                        )}
                        <span className="truncate text-slate-800 dark:text-slate-100">
                          {isOutgoing ? 'Kirim ke' : 'Terima dari'}{' '}
                          <span className="font-mono text-cyan-700 dark:text-[#22D3EE]">
                            {counterpartyHandle}
                          </span>
                        </span>
                      </div>

                      {item.status === 'claimed' ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Masuk Saldo</span>
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            {isOutgoing ? 'Terkirim' : 'Memproses...'}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <p
                        className={`font-mono text-sm font-bold tabular-nums break-all ${
                          isOutgoing
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-emerald-600 dark:text-[#22C55E]'
                        }`}
                      >
                        {isOutgoing ? '-' : '+'}
                        {item.amount.toFixed(8)} BOSSX
                      </p>
                      <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {counterpartyName}
                      </span>
                    </div>

                    {item.note && (
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 break-words">
                        Catatan: {item.note}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="min-w-0 font-mono truncate">ID: {item.id}</span>
                      <span className="shrink-0 font-mono tabular-nums">
                        {item.createdAtText}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
