import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  Gift,
  Info,
  Link2,
  Mail,
  Percent,
  Search,
  Share2,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {type FormEvent, useMemo, useState} from 'react';
import type {
  ReferralBonusRecord,
  ReferralRecord,
  RegisteredValidatorRecord,
} from '../types/masternode';
import {copyTextToClipboard} from '../utils/clipboard';
import {BossXLogoMark} from './BossXLogo';

interface ReferralViewProps {
  myValidatorUid: string;
  bossxBalance: number;
  myUpline: ReferralRecord | null;
  invitedMembers: ReferralRecord[];
  referralBonuses?: ReferralBonusRecord[];
  canViewRegistrationRegistry?: boolean;
  registrationRegistry?: RegisteredValidatorRecord[];
  onBindReferrer: (rawCode: string) => Promise<{ok: boolean; message: string}>;
  onClaimReferralBonus: (
    target?: string[] | {referralRefereeUids?: string[]; bonusIds?: string[]}
  ) => Promise<{ok: boolean; message: string}>;
}

const REFERRAL_RATE_PERCENT = 5;

export function ReferralView({
  myValidatorUid,
  bossxBalance,
  myUpline,
  invitedMembers,
  referralBonuses = [],
  canViewRegistrationRegistry = false,
  registrationRegistry = [],
  onBindReferrer,
  onClaimReferralBonus,
}: ReferralViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyWarning, setCopyWarning] = useState<string | null>(null);
  const [registrySearch, setRegistrySearch] = useState('');
  const [copiedEmailUid, setCopiedEmailUid] = useState<string | null>(null);

  const [referrerInput, setReferrerInput] = useState('');
  const [isBinding, setIsBinding] = useState(false);
  const [bindFeedback, setBindFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [claimingUid, setClaimingUid] = useState<string | null>(null);
  const [claimFeedback, setClaimFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const cleanCode = myValidatorUid.trim().toLowerCase();
  const inviteOrigin =
    typeof window !== 'undefined'
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : 'https://bossx.masternode';
  const inviteUrl = `${inviteOrigin}/?ref=${encodeURIComponent(cleanCode)}`;

  const sortedInvites = useMemo(
    () => [...invitedMembers].sort((a, b) => b.createdAtMs - a.createdAtMs),
    [invitedMembers]
  );

  const bonusesByReferee = useMemo(() => {
    const map = new Map<string, ReferralBonusRecord[]>();
    for (const bonus of referralBonuses) {
      const list = map.get(bonus.refereeUid) ?? [];
      list.push(bonus);
      map.set(bonus.refereeUid, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        [...list].sort((a, b) => a.slotIndex - b.slotIndex)
      );
    }
    return map;
  }, [referralBonuses]);

  const stats = useMemo(() => {
    let claimedBossx = 0;
    let pendingBossx = 0;
    let waitingStakeCount = 0;

    for (const member of sortedInvites) {
      if (member.rewardStatus === 'claimed') {
        claimedBossx += member.rewardBossx;
      } else if (member.rewardBossx > 0) {
        pendingBossx += member.rewardBossx;
      } else {
        waitingStakeCount += 1;
      }
    }

    for (const bonus of referralBonuses) {
      if (bonus.rewardStatus === 'claimed') {
        claimedBossx += bonus.rewardBossx;
      } else if (bonus.rewardBossx > 0) {
        pendingBossx += bonus.rewardBossx;
      }
    }

    return {
      totalInvites: sortedInvites.length,
      claimedBossx,
      pendingBossx,
      waitingStakeCount,
    };
  }, [referralBonuses, sortedInvites]);

  const filteredRegistry = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    if (!q) return registrationRegistry;
    return registrationRegistry.filter((item) => {
      return (
        item.email.toLowerCase().includes(q) ||
        item.displayName.toLowerCase().includes(q) ||
        item.validatorUid.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        item.referrerValidatorUid.toLowerCase().includes(q) ||
        item.referrerDisplayName.toLowerCase().includes(q)
      );
    });
  }, [registrationRegistry, registrySearch]);

  const handleCopyRegistryEmail = async (uid: string, email: string) => {
    if (!email) return;
    const ok = await copyTextToClipboard(email);
    if (!ok) return;
    setCopiedEmailUid(uid);
    window.setTimeout(() => {
      setCopiedEmailUid((prev) => (prev === uid ? null : prev));
    }, 1800);
  };

  const handleExportRegistryCsv = () => {
    if (filteredRegistry.length === 0) return;
    const escapeCell = (raw: string) => {
      const safeFormula = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safeFormula.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Validator UID',
      'Nama',
      'Email',
      'Username',
      'Metode Daftar',
      'Pengundang UID',
      'Nama Pengundang',
      'Jumlah Key',
      'Total Access Key (BossX)',
      'Total Bonus 5% (BossX)',
      'Indikasi Self-Referral',
      'Waktu Daftar',
    ];
    const rows = filteredRegistry.map((item) => [
      `@${item.validatorUid}`,
      item.displayName,
      item.email,
      item.username,
      item.authProvider,
      item.referrerValidatorUid ? `@${item.referrerValidatorUid}` : '-',
      item.referrerDisplayName || '-',
      String(item.accessKeyCount ?? 0),
      String(item.refereeStakeAmount || 0),
      String(item.totalBonusBossx ?? 0),
      item.isSuspectedSelfReferral ? 'Ya (Email Kanonik Sama)' : 'Tidak',
      item.createdAtText,
    ]);
    const csvContent = [headers, ...rows]
      .map((line) => line.map((cell) => escapeCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bossx-pendaftar-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = async () => {
    setCopyWarning(null);
    const ok = await copyTextToClipboard(cleanCode);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setCopyWarning(
        `Browser memblokir salin otomatis. Anda cukup mengetik kode "${cleanCode}" di menu Referral akun baru.`
      );
    }
  };

  const handleCopyLink = async () => {
    setCopyWarning(null);
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopyWarning(
        'Browser memblokir salin otomatis di mode preview. Ketuk kolom tautan di atas untuk memilih semua lalu salin manual, atau cukup masukkan kode referral setelah daftar.'
      );
    }
  };

  const handleBindSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBindFeedback(null);

    const normalized = referrerInput.trim().replace(/^@+/, '').toLowerCase();
    if (!normalized) {
      setBindFeedback({
        type: 'error',
        text: 'Masukkan kode referral @uid pengundang terlebih dahulu.',
      });
      return;
    }

    if (normalized === cleanCode) {
      setBindFeedback({
        type: 'error',
        text: 'Anda tidak dapat menggunakan kode referral milik sendiri.',
      });
      return;
    }

    setIsBinding(true);
    try {
      const result = await onBindReferrer(normalized);
      if (result.ok) {
        setBindFeedback({type: 'success', text: result.message});
        setReferrerInput('');
      } else {
        setBindFeedback({type: 'error', text: result.message});
      }
    } finally {
      setIsBinding(false);
    }
  };

  const handleClaimMemberPrimary = async (refereeUid: string) => {
    setClaimFeedback(null);
    setClaimingUid(`key1-${refereeUid}`);
    try {
      const result = await onClaimReferralBonus({referralRefereeUids: [refereeUid]});
      setClaimFeedback({
        type: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setClaimingUid(null);
    }
  };

  const handleClaimExtraBonus = async (bonusId: string) => {
    setClaimFeedback(null);
    setClaimingUid(`bonus-${bonusId}`);
    try {
      const result = await onClaimReferralBonus({bonusIds: [bonusId]});
      setClaimFeedback({
        type: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setClaimingUid(null);
    }
  };

  const handleClaimMemberAll = async (refereeUid: string) => {
    setClaimFeedback(null);
    setClaimingUid(`member-${refereeUid}`);
    try {
      const result = await onClaimReferralBonus([refereeUid]);
      setClaimFeedback({
        type: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setClaimingUid(null);
    }
  };

  const handleClaimAll = async () => {
    setClaimFeedback(null);
    setClaimingUid('ALL');
    try {
      const result = await onClaimReferralBonus();
      setClaimFeedback({
        type: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setClaimingUid(null);
    }
  };

  return (
    <div className="bossx-page-enter space-y-5">
      {/* Top Page Header Banner */}
      <section
        aria-label="Header Program Referral"
        className="bossx-surface-gold flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Users
              className="h-5 w-5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
              strokeWidth={2}
            />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F8F9FB] sm:text-xl">
              Referral Program BossX ({REFERRAL_RATE_PERCENT}%)
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Bagikan kode referral @{cleanCode} dan dapatkan bonus {REFERRAL_RATE_PERCENT}% setiap kali validator undangan membeli Access Key ke-1 hingga ke-5.
          </p>
        </div>

        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/10 text-[#9A7426] dark:border-[#E2BC5E]/30 dark:text-[#E8C76A]"
        >
          <Gift className="h-4 w-4" />
        </span>
      </section>

      {/* Top 3 Summary KPI Cards */}
      <section
        aria-label="Ringkasan Statistik Referral"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        {/* Total Invites */}
        <div className="bossx-surface flex items-center justify-between gap-4 rounded-2xl p-5">
          <div className="min-w-0">
            <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Validator Diundang
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.totalInvites}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Akun
              </span>
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:border-[#22D3EE]/30 dark:text-[#22D3EE]">
            <UserPlus className="h-4 w-4" />
          </span>
        </div>

        {/* Claimed Bonus */}
        <div className="bossx-surface flex items-center justify-between gap-4 rounded-2xl p-5">
          <div className="min-w-0">
            <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Bonus Terklaim ({REFERRAL_RATE_PERCENT}%)
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-600 dark:text-[#22C55E] tabular-nums sm:text-2xl break-all">
              {stats.claimedBossx.toFixed(8)}{' '}
              <span className="text-xs font-semibold">BossX</span>
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:border-[#22C55E]/30 dark:text-[#22C55E]">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </div>

        {/* Pending Bonus + Claim All Action */}
        <div className="bossx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="min-w-0">
            <p className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Bonus {REFERRAL_RATE_PERCENT}% Siap Diklaim
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-[#9A7426] dark:text-[#E8C76A] tabular-nums sm:text-2xl break-all">
              {stats.pendingBossx.toFixed(8)}{' '}
              <span className="text-xs font-semibold">BossX</span>
            </p>
          </div>

          {stats.pendingBossx > 0 ? (
            <button
              type="button"
              onClick={() => void handleClaimAll()}
              disabled={claimingUid !== null}
              className="bossx-btn-gold inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold disabled:opacity-60 transition-all whitespace-nowrap"
            >
              <Coins className="h-3.5 w-3.5" />
              <span>
                {claimingUid === 'ALL'
                  ? 'Mengklaim...'
                  : `Klaim Bonus (${Number(stats.pendingBossx.toFixed(4))} BossX)`}
              </span>
            </button>
          ) : (
            <BossXLogoMark className="h-10 w-10 shrink-0" roundedClassName="rounded-xl" />
          )}
        </div>
      </section>

      {claimFeedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${
            claimFeedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/35 dark:text-rose-300'
          }`}
        >
          {claimFeedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{claimFeedback.text}</span>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Share Code/Link + Bind Referrer */}
        <div className="lg:col-span-6 space-y-5">
          {/* Card 1: Share Referral Code & Link */}
          <section
            aria-label="Bagikan Kode dan Link Referral"
            className="bossx-surface rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Kode & Link Undangan Anda
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Komisi {REFERRAL_RATE_PERCENT}% dari nilai pembelian Access Key undangan · saldo aktif{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {bossxBalance.toFixed(8)} BossX
                  </span>
                </p>
              </div>
              <Share2 className="h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#E8C76A]" />
            </div>

            <div className="mt-5 space-y-4">
              {/* Kode Referral */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Kode Referral (@uid)
                </p>
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                  <div className="bossx-well flex h-11 min-w-0 flex-1 items-center rounded-xl px-3.5 font-mono text-sm font-bold text-cyan-700 dark:text-[#22D3EE]">
                    {cleanCode}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1] transition-colors whitespace-nowrap"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Kode</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Link Referral */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tautan Undangan Langsung
                </p>
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                  <div className="bossx-well flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3.5">
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      readOnly
                      aria-label="Tautan Undangan Langsung"
                      value={inviteUrl}
                      onClick={(e) => e.currentTarget.select()}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 bg-transparent font-mono text-xs text-slate-700 focus:outline-none dark:text-slate-200"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/10 px-4 text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/35 dark:text-[#E8C76A] transition-colors whitespace-nowrap"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </div>
                {copyWarning && (
                  <p className="mt-2 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                    {copyWarning}
                  </p>
                )}
              </div>

              {/* Skema Perhitungan 5% */}
              <div className="flex items-start gap-2.5 rounded-xl border border-[#C9A24D]/30 bg-[#C9A24D]/[0.06] p-3.5 text-xs text-slate-600 dark:border-[#E2BC5E]/25 dark:text-slate-300">
                <Percent className="mt-0.5 h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#E8C76A]" />
                <p className="leading-relaxed">
                  Skema bonus <span className="font-semibold text-slate-900 dark:text-slate-100">{REFERRAL_RATE_PERCENT}%</span> diberikan otomatis setiap kali downline membeli Access Key ke-1 hingga ke-5 (misal pembelian <span className="font-mono font-semibold">1.000 BossX</span> menghasilkan bonus <span className="font-mono font-semibold text-[#9A7426] dark:text-[#E8C76A]">50 BossX</span>, berlaku anti self-referral).
                </p>
              </div>
            </div>
          </section>

          {/* Card 2: Upline / Pengundang (Bind Once) */}
          <section
            aria-label="Pengundang Akun Anda"
            className="bossx-surface rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Pengundang Akun (Upline)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Penautan kode pengundang hanya dapat dilakukan 1 kali secara permanen.
                </p>
              </div>
              <UserCheck className="h-4 w-4 shrink-0 text-cyan-700 dark:text-[#22D3EE]" />
            </div>

            {myUpline ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 dark:border-emerald-400/30">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Akun Anda Terhubung dengan Pengundang
                  </p>
                  <p className="mt-1 truncate font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {myUpline.referrerDisplayName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-cyan-700 dark:text-[#22D3EE]">
                    @{myUpline.referrerValidatorUid}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Terhubung</span>
                </span>
              </div>
            ) : (
              <form onSubmit={handleBindSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label
                    htmlFor="referral-upline-input"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Masukkan Kode Referral Pengundang (@uid)
                  </label>
                  <input
                    id="referral-upline-input"
                    type="text"
                    maxLength={25}
                    value={referrerInput}
                    onChange={(e) => {
                      setReferrerInput(e.target.value);
                      setBindFeedback(null);
                    }}
                    placeholder="Contoh: 001x"
                    className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 font-mono text-xs sm:text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
                  />
                </div>

                {bindFeedback && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                      bindFeedback.type === 'success'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
                        : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/35 dark:text-rose-300'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{bindFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBinding}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-600/35 bg-cyan-500/10 px-4 text-xs font-bold text-cyan-800 hover:bg-cyan-500/20 disabled:opacity-50 dark:border-[#00E5FF]/35 dark:text-[#22D3EE] transition-colors whitespace-nowrap"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>
                    {isBinding
                      ? 'Menautkan Kode...'
                      : 'Kaitkan Kode Pengundang'}
                  </span>
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right Column: Invited Members List */}
        <section
          aria-label="Daftar Validator Undangan"
          className="bossx-surface lg:col-span-6 flex flex-col rounded-2xl p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Daftar Validator Undangan
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {stats.totalInvites} Terdaftar
            </span>
          </div>

          {sortedInvites.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-500">
                <Users className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum Ada Validator Undangan
              </p>
              <p className="mt-1 max-w-[290px] text-xs text-slate-500 dark:text-slate-400">
                Bagikan kode <span className="font-mono font-semibold">@{cleanCode}</span> atau link referral Anda untuk mendapatkan bonus {REFERRAL_RATE_PERCENT}% dari setiap pembelian Access Key undangan.
              </p>
            </div>
          ) : (
            <ul className="mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
              {sortedInvites.map((member) => {
                const memberExtraBonuses = bonusesByReferee.get(member.refereeUid) ?? [];
                const isPrimaryClaimed = member.rewardStatus === 'claimed';
                const isWaitingPrimaryStake = member.rewardBossx <= 0;
                const pendingForMember =
                  (!isPrimaryClaimed && member.rewardBossx > 0 ? member.rewardBossx : 0) +
                  memberExtraBonuses.reduce(
                    (sum, b) => (b.rewardStatus === 'pending' ? sum + b.rewardBossx : sum),
                    0
                  );
                const pendingCountForMember =
                  (!isPrimaryClaimed && member.rewardBossx > 0 ? 1 : 0) +
                  memberExtraBonuses.filter((b) => b.rewardStatus === 'pending').length;

                return (
                  <li
                    key={member.refereeUid}
                    className="bossx-well rounded-xl p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {member.refereeDisplayName}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-cyan-700 dark:text-[#22D3EE]">
                          @{member.refereeValidatorUid}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {pendingCountForMember > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleClaimMemberAll(member.refereeUid)}
                            disabled={claimingUid !== null}
                            className="bossx-btn-gold inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[11px] font-bold disabled:opacity-60 transition-all whitespace-nowrap"
                          >
                            <Coins className="h-3 w-3" />
                            <span>
                              {claimingUid === `member-${member.refereeUid}` || claimingUid === 'ALL'
                                ? 'Proses...'
                                : `Klaim Semua (+${Number(pendingForMember.toFixed(4))})`}
                            </span>
                          </button>
                        )}
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {member.createdAtText}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2 border-t border-slate-200/70 pt-2.5 text-xs dark:border-white/[0.06]">
                      {/* Key #1 Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white/75 px-3 py-2 dark:border-white/[0.05] dark:bg-[#070E1C]/60">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            Key #1
                          </span>
                          {member.refereeStakeAmount > 0 ? (
                            <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {member.refereeStakeAmount.toLocaleString('id-ID')} BossX ·{' '}
                              <strong className="text-[#9A7426] dark:text-[#E8C76A]">
                                +{member.rewardBossx.toFixed(4)} BossX (5%)
                              </strong>
                            </span>
                          ) : (
                            <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                              Belum membeli Access Key
                            </span>
                          )}
                        </div>

                        {isPrimaryClaimed ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E] whitespace-nowrap">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Terklaim</span>
                          </span>
                        ) : isWaitingPrimaryStake ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Menunggu Key #1</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleClaimMemberPrimary(member.refereeUid)}
                            disabled={claimingUid !== null}
                            className="bossx-btn-gold inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-60 transition-all whitespace-nowrap"
                          >
                            <Coins className="h-3 w-3" />
                            <span>
                              {claimingUid === `key1-${member.refereeUid}` ||
                              claimingUid === `member-${member.refereeUid}` ||
                              claimingUid === 'ALL'
                                ? 'Proses...'
                                : `Klaim +${Number(member.rewardBossx.toFixed(4))}`}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Keys #2..#5 Rows */}
                      {memberExtraBonuses.map((bonus) => {
                        const isBonusClaimed = bonus.rewardStatus === 'claimed';
                        const isClaimingThisBonus =
                          claimingUid === `bonus-${bonus.id}` ||
                          claimingUid === `member-${member.refereeUid}` ||
                          claimingUid === 'ALL';
                        return (
                          <div
                            key={bonus.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white/75 px-3 py-2 dark:border-white/[0.05] dark:bg-[#070E1C]/60"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[11px] font-bold text-cyan-700 dark:text-[#22D3EE]">
                                Key #{bonus.slotIndex + 1}
                              </span>
                              <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {bonus.stakeAmount.toLocaleString('id-ID')} BossX ·{' '}
                                <strong className="text-[#9A7426] dark:text-[#E8C76A]">
                                  +{bonus.rewardBossx.toFixed(4)} BossX (5%)
                                </strong>
                              </span>
                            </div>

                            {isBonusClaimed ? (
                              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E] whitespace-nowrap">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Terklaim</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleClaimExtraBonus(bonus.id)}
                                disabled={claimingUid !== null}
                                className="bossx-btn-gold inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-60 transition-all whitespace-nowrap"
                              >
                                <Coins className="h-3 w-3" />
                                <span>
                                  {isClaimingThisBonus
                                    ? 'Proses...'
                                    : `Klaim +${Number(bonus.rewardBossx.toFixed(4))}`}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Admin-Only Global Registration & Referrer Data */}
      {canViewRegistrationRegistry && (
        <section
          aria-label="Data Seluruh Pendaftar dan Pengundang"
          className="bossx-surface rounded-2xl p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-4 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#9A7426] dark:text-[#E8C76A]" />
                <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Data Seluruh Pendaftar &amp; Pengundang
                </h3>
                <span className="rounded-md border border-[#C9A24D]/40 bg-[#C9A24D]/12 px-2 py-0.5 font-mono text-[11px] font-bold text-[#8A691E] dark:border-[#E2BC5E]/35 dark:text-[#F3D78B] tabular-nums">
                  {filteredRegistry.length} Akun
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Pantau email setiap akun yang mendaftar beserta validator yang mereferensikannya secara real-time.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-[230px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={registrySearch}
                  onChange={(e) => setRegistrySearch(e.target.value)}
                  placeholder="Cari email, @uid, atau pengundang..."
                  className="h-10 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 pr-3 pl-8.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E]"
                />
              </div>

              <button
                type="button"
                onClick={handleExportRegistryCsv}
                disabled={filteredRegistry.length === 0}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/12 px-3.5 text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/20 disabled:opacity-50 dark:border-[#E2BC5E]/35 dark:text-[#E8C76A] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh CSV</span>
              </button>
            </div>
          </div>

          {filteredRegistry.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Mail className="h-6 w-6 text-slate-400 dark:text-slate-500" />
              <p className="mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                {registrySearch.trim()
                  ? 'Tidak ada pendaftar yang cocok dengan kata pencarian.'
                  : 'Belum ada data pendaftar yang tercatat.'}
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
                    <th className="py-2.5 pr-4">Pendaftar</th>
                    <th className="py-2.5 pr-4">Email / Metode</th>
                    <th className="py-2.5 pr-4">Direferensikan Oleh</th>
                    <th className="py-2.5 pr-4">Status Access Key</th>
                    <th className="py-2.5 text-right">Waktu Daftar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                  {filteredRegistry.map((item) => {
                    const isCopied = copiedEmailUid === item.uid;
                    const providerLabel =
                      item.authProvider === 'google'
                        ? 'Google'
                        : item.authProvider === 'username'
                          ? 'Username'
                          : 'Email';
                    return (
                      <tr
                        key={item.uid}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3 pr-4 align-top">
                          <p className="font-display font-semibold text-slate-900 dark:text-slate-100">
                            {item.displayName}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] font-semibold text-cyan-700 dark:text-[#22D3EE]">
                            @{item.validatorUid}
                          </p>
                        </td>

                        <td className="py-3 pr-4 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                              {item.email || '-'}
                            </span>
                            {item.email && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyRegistryEmail(item.uid, item.email)
                                }
                                title="Salin email"
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-400 dark:hover:text-white"
                              >
                                {isCopied ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-white/[0.08] dark:text-slate-300">
                              {providerLabel}
                            </span>
                            {item.username && (
                              <span className="font-mono">
                                user: {item.username}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 pr-4 align-top">
                          {item.referrerValidatorUid ? (
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-mono font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                                  @{item.referrerValidatorUid}
                                </p>
                                {item.isSuspectedSelfReferral && (
                                  <span
                                    title="Email kanonik sama dengan akun pengundang (indikasi self-referral)"
                                    className="inline-flex items-center gap-1 rounded bg-rose-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-600 dark:bg-rose-400/15 dark:text-rose-300"
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    <span>Self-Ref</span>
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {item.referrerDisplayName || 'Validator BossX'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.validatorUid === '001x'
                                ? 'Master Owner Utama'
                                : 'Tanpa Pengundang'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 pr-4 align-top">
                          {item.refereeStakeAmount >= 10 ? (
                            <div>
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E] tabular-nums">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {item.accessKeyCount ?? 1} Key ·{' '}
                                  {item.refereeStakeAmount.toLocaleString('id-ID')}{' '}
                                  BossX
                                </span>
                              </span>
                              {(item.totalBonusBossx ?? 0) > 0 && (
                                <p className="mt-0.5 font-mono text-[10px] text-[#9A7426] dark:text-[#E8C76A] tabular-nums">
                                  Bonus 5%: +{(item.totalBonusBossx ?? 0).toFixed(4)} BossX
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              <span>Terdaftar</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 text-right align-top font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {item.createdAtText}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
