import {
  AlertCircle,
  ArrowRight,
  KeyRound,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import {type FormEvent, useState} from 'react';
import type {AuthProviderKind} from '../types/auth';
import {BossXLogo} from './BossXLogo';

interface RegistrationActivationViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  email: string;
  photoURL: string;
  authProvider: AuthProviderKind;
  initialDisplayName: string;
  initialReferralCode: string;
  reason: 'register_required' | 'invalid_referral';
  initialError?: string | null;
  onCompleteRegistration: (
    referralCode: string,
    displayName: string
  ) => Promise<{ok: boolean; message: string}>;
  onCancelAndSignOut: () => Promise<void> | void;
}

export function RegistrationActivationView({
  theme,
  onToggleTheme,
  email,
  photoURL,
  authProvider,
  initialDisplayName,
  initialReferralCode,
  reason,
  initialError,
  onCompleteRegistration,
  onCancelAndSignOut,
}: RegistrationActivationViewProps) {
  const [displayName, setDisplayName] = useState(
    initialDisplayName || 'Validator BossX'
  );
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );

  const isLight = theme === 'light';
  const providerLabel =
    authProvider === 'google'
      ? 'Google'
      : authProvider === 'username'
        ? 'Username'
        : 'Email';

  const initials = (displayName || email || 'BX')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
    .slice(0, 2);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || signingOut) return;
    setErrorMessage(null);

    const cleanName = displayName.trim().slice(0, 80);
    if (!cleanName) {
      setErrorMessage('Nama lengkap validator wajib diisi.');
      return;
    }

    const normalizedCode = referralCode
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_\-]/g, '')
      .slice(0, 24);

    if (!normalizedCode || !/^[a-z0-9_\-]{1,24}$/.test(normalizedCode)) {
      setErrorMessage(
        'Masukkan kode referral aktif (@uid) yang valid dari pengundang Anda, contoh: 001x atau 101x.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCompleteRegistration(normalizedCode, cleanName);
      if (!result.ok) {
        setErrorMessage(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (submitting || signingOut) return;
    setSigningOut(true);
    try {
      await onCancelAndSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="luxury-grid-surface relative flex min-h-dvh w-full flex-col justify-between bg-[#F4F5F7] text-slate-900 dark:bg-[#07090E] dark:text-[#F3F4F6]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(201,162,77,0.12),transparent_65%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(226,188,94,0.09),transparent_65%)]"
      />

      <header className="sticky top-0 z-20 flex h-14 sm:h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-3.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0A0E17]/85 sm:px-6 lg:px-10">
        <div className="shrink-0">
          <BossXLogo />
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isLight ? 'Aktifkan Mode Gelap' : 'Aktifkan Mode Terang'}
          className="inline-flex h-10 min-h-[44px] min-w-[44px] sm:min-w-0 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200/85 bg-white px-3 sm:px-3.5 text-xs font-semibold text-slate-700 hover:border-[#C9A24D]/50 hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-[#E2BC5E]/40 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
        >
          {isLight ? (
            <>
              <Moon className="h-4 w-4" />
              <span className="hidden sm:inline">Mode Gelap</span>
            </>
          ) : (
            <>
              <Sun className="h-4 w-4 text-[#E8C76A]" />
              <span className="hidden sm:inline">Mode Terang</span>
            </>
          )}
        </button>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[540px] flex-1 flex-col items-center justify-center px-3.5 py-8 sm:px-6">
        <div className="bossx-surface-gold w-full rounded-3xl p-5 sm:p-7 lg:p-8">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
                Aktivasi Validator Baru
              </p>
              <h1 className="mt-1 font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Selesaikan Pendaftaran Akun
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Setiap validator baru wajib terverifikasi melalui kode referral
                aktif sebelum mendapatkan UID berurutan dan mengakses dashboard.
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]">
              <ShieldCheck className="h-5 w-5" />
            </span>
          </div>

          {/* Authenticated Account Info Card */}
          <div className="bossx-well mt-5 flex items-center justify-between gap-3 rounded-2xl p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={displayName || 'Validator BossX'}
                  className="h-10 w-10 shrink-0 rounded-xl border border-[#C9A24D]/40 object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/15 font-display text-xs font-bold text-[#9A7426] dark:text-[#E8C76A]">
                  {initials || 'BX'}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {displayName || 'Validator Baru'}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {email || 'Akun terautentikasi'}
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-[#0D1526] dark:text-slate-300">
              {providerLabel}
            </span>
          </div>

          {/* Guidance or Error Banner */}
          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-700 dark:border-rose-400/35 dark:text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{errorMessage}</p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-[#C9A24D]/35 bg-[#C9A24D]/10 p-3 text-xs leading-relaxed text-[#7F5E17] dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/10 dark:text-[#F3D78B]">
              {reason === 'register_required'
                ? 'Akun ini belum terdaftar di sistem BossX. Lengkapi nama validator dan masukkan kode referral aktif (@uid) dari pengundang untuk mengaktifkan akun.'
                : 'Kode referral sebelumnya belum valid atau belum terdaftar. Masukkan @uid validator aktif untuk melanjutkan aktivasi.'}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="reg-display-name"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Nama Lengkap Validator
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-display-name"
                  type="text"
                  maxLength={80}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Contoh: Fery Muliawan"
                  className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#0D1526]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-referral-code"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Kode Referral Aktif (@uid) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A7426] dark:text-[#E8C76A]" />
                <input
                  id="reg-referral-code"
                  type="text"
                  maxLength={25}
                  required
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value)}
                  placeholder="Contoh: 001x atau 101x"
                  className="h-11 w-full rounded-xl border border-[#C9A24D]/45 bg-slate-50/80 pr-3.5 pl-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-[#E2BC5E]/40 dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#0D1526]"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Wajib diisi menggunakan @uid validator yang sudah aktif dan terdaftar di BossX.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting || signingOut}
                className="bossx-btn-gold inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 font-display text-xs font-bold transition-all disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? 'Memverifikasi Kode Referral...'
                    : 'Verifikasi Kode & Aktifkan Akun'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleCancel}
                disabled={submitting || signingOut}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200/90 bg-white px-4 font-display text-xs font-semibold text-slate-700 hover:border-rose-400/50 hover:text-rose-600 disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#0D1322] dark:text-slate-300 dark:hover:border-rose-400/40 dark:hover:text-rose-300 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>
                  {signingOut
                    ? 'Keluar dari sesi...'
                    : 'Batalkan & Kembali ke Login'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </main>

      <footer className="relative z-10 border-t border-slate-200/80 py-5 text-center text-[11px] text-slate-500 dark:border-white/[0.07] dark:text-slate-500">
        BossX Master Access Validator · Registrasi Terverifikasi Referral
      </footer>
    </div>
  );
}
