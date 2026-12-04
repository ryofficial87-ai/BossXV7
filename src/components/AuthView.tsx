import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import {type FormEvent, useEffect, useRef, useState} from 'react';
import authVaultShowcase from '../assets/images/auth_vault_showcase_1795998588269.jpg';
import {auth, googleProvider} from '../firebase';
import {USERNAME_PATTERN, usernameToSyntheticEmail} from '../types/auth';
import {
  STORAGE_KEYS,
  safeGetStorageItem,
  safeRemoveStorageItem,
  safeSetStorageItem,
  type AuthIntentInfo,
} from '../utils/masternodeEngine';
import {BossXLogo} from './BossXLogo';
import {LandingContentSections} from './LandingContentSections';

interface AuthViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthIntent?: (intent: AuthIntentInfo) => void;
}

function normalizeReferralInput(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_\-]/g, '')
    .slice(0, 24);
}

function readInitialReferralCode(): string {
  if (typeof window !== 'undefined') {
    const urlRef = new URLSearchParams(window.location.search).get('ref');
    const normalizedUrlRef = urlRef ? normalizeReferralInput(urlRef) : '';
    if (normalizedUrlRef) {
      return normalizedUrlRef;
    }
  }
  const stored = safeGetStorageItem(STORAGE_KEYS.pendingRefCode);
  return stored ? normalizeReferralInput(stored) : '';
}

type AuthMode = 'login' | 'register';
type CredentialMethod = 'username' | 'email';

function mapFirebaseAuthError(error: unknown): {
  message: string;
  needsEmailProviderEnable: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: string}).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return {
        message:
          'Metode login Username/Email & Password belum diaktifkan di Firebase Console proyek Anda. Aktifkan provider "Email/Password" di Authentication > Sign-in method, atau gunakan tombol Masuk dengan Google.',
        needsEmailProviderEnable: true,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        message: 'Username/Email atau password salah. Silakan periksa kembali.',
        needsEmailProviderEnable: false,
      };
    case 'auth/email-already-in-use':
      return {
        message:
          'Username atau email ini sudah terdaftar. Silakan pindah ke tab Masuk.',
        needsEmailProviderEnable: false,
      };
    case 'auth/invalid-email':
      return {
        message: 'Format alamat email tidak valid.',
        needsEmailProviderEnable: false,
      };
    case 'auth/weak-password':
      return {
        message: 'Password minimal harus terdiri dari 6 karakter.',
        needsEmailProviderEnable: false,
      };
    case 'auth/too-many-requests':
      return {
        message:
          'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat lalu coba lagi.',
        needsEmailProviderEnable: false,
      };
    case 'auth/popup-closed-by-user':
      return {
        message: 'Jendela login Google ditutup sebelum selesai.',
        needsEmailProviderEnable: false,
      };
    case 'auth/popup-blocked':
      return {
        message:
          'Popup Google diblokir oleh browser. Izinkan popup lalu coba klik lagi.',
        needsEmailProviderEnable: false,
      };
    case 'auth/network-request-failed':
      return {
        message:
          'Koneksi internet terputus atau tidak stabil. Periksa jaringan seluler/Wi-Fi Anda lalu coba lagi.',
        needsEmailProviderEnable: false,
      };
    case 'auth/web-storage-unsupported':
      return {
        message:
          'Browser seluler Anda memblokir penyimpanan sesi atau cookie. Aktifkan cookie/storage atau buka langsung di Chrome/Safari.',
        needsEmailProviderEnable: false,
      };
    case 'auth/unauthorized-domain': {
      const currentHost =
        typeof window !== 'undefined' && window.location.hostname
          ? window.location.hostname
          : 'domain aplikasi ini';
      return {
        message: `Domain "${currentHost}" belum masuk daftar Authorized Domains di Firebase Authentication. Tambahkan domain ini di Firebase Console > Authentication > Settings > Authorized domains, atau hubungkan proyek Firebase baru untuk aplikasi ini.`,
        needsEmailProviderEnable: false,
      };
    }
    default: {
      const msg =
        error instanceof Error ? error.message : 'Gagal melakukan autentikasi.';
      return {
        message: msg,
        needsEmailProviderEnable: false,
      };
    }
  }
}

const GOOGLE_REDIRECT_PENDING_KEY = 'bossx_google_redirect_pending';

export function AuthView({
  theme,
  onToggleTheme,
  onAuthIntent,
}: AuthViewProps) {
  const [initialRefCode] = useState<string>(() => readInitialReferralCode());
  const [mode, setMode] = useState<AuthMode>(() =>
    initialRefCode ? 'register' : 'login'
  );
  const [method, setMethod] = useState<CredentialMethod>('username');
  const [displayName, setDisplayName] = useState('');
  const [referralCode, setReferralCode] = useState<string>(initialRefCode);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [heroImageError, setHeroImageError] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    needsEmailProviderEnable: boolean;
  } | null>(null);

  const isLight = theme === 'light';
  const onAuthIntentRef = useRef(onAuthIntent);
  onAuthIntentRef.current = onAuthIntent;

  useEffect(() => {
    let active = true;
    if (typeof window !== 'undefined') {
      try {
        if (window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) === '1') {
          const isRegisterRedirect =
            safeGetStorageItem(STORAGE_KEYS.pendingRegisterIntent) === '1';
          const storedRef = safeGetStorageItem(STORAGE_KEYS.pendingRefCode);
          onAuthIntentRef.current?.({
            authProvider: 'google',
            authMode: isRegisterRedirect ? 'register' : 'login',
            referralCode: storedRef
              ? normalizeReferralInput(storedRef)
              : undefined,
          });
          setGoogleSubmitting(true);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    getRedirectResult(auth)
      .catch((error: unknown) => {
        if (!active) return;
        setErrorBanner(mapFirebaseAuthError(error));
      })
      .finally(() => {
        if (typeof window !== 'undefined') {
          try {
            window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
          } catch {
            // Ignore
          }
        }
        if (active) {
          setGoogleSubmitting(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorBanner(null);
  };

  const handleMethodChange = (nextMethod: CredentialMethod) => {
    setMethod(nextMethod);
    setErrorBanner(null);
  };

  const validateRegisterReferral = (): string | null => {
    const cleanRef = normalizeReferralInput(referralCode);
    if (!cleanRef || !/^[a-z0-9_\-]{1,24}$/.test(cleanRef)) {
      setErrorBanner({
        message:
          'Kode referral aktif (@uid) wajib diisi sebelum mendaftar, termasuk saat mendaftar menggunakan akun Google.',
        needsEmailProviderEnable: false,
      });
      return null;
    }
    return cleanRef;
  };

  const handleCredentialSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorBanner(null);

    let cleanRefCode: string | undefined;
    if (mode === 'register') {
      const validated = validateRegisterReferral();
      if (!validated) return;
      cleanRefCode = validated;
    }

    const trimmedPassword = password;
    if (trimmedPassword.length < 6) {
      setErrorBanner({
        message: 'Password minimal 6 karakter.',
        needsEmailProviderEnable: false,
      });
      return;
    }

    let targetEmail = '';
    let cleanUsername = '';
    let cleanDisplayName = displayName.trim().slice(0, 80);

    if (method === 'username') {
      cleanUsername = username.trim().toLowerCase();
      if (!USERNAME_PATTERN.test(cleanUsername)) {
        setErrorBanner({
          message:
            'Username harus 3–24 karakter (huruf, angka, atau underscore _).',
          needsEmailProviderEnable: false,
        });
        return;
      }
      targetEmail = usernameToSyntheticEmail(cleanUsername);
      if (!cleanDisplayName) {
        cleanDisplayName = username.trim().slice(0, 80);
      }
    } else {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 160) {
        setErrorBanner({
          message: 'Masukkan alamat email yang valid (maksimal 160 karakter).',
          needsEmailProviderEnable: false,
        });
        return;
      }
      targetEmail = cleanEmail;
      if (!cleanDisplayName) {
        cleanDisplayName = cleanEmail.split('@')[0]?.slice(0, 80) || 'Validator';
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'register' && cleanRefCode) {
        safeSetStorageItem(STORAGE_KEYS.pendingRefCode, cleanRefCode);
        safeSetStorageItem(STORAGE_KEYS.pendingRegisterIntent, '1');
      } else {
        safeRemoveStorageItem(STORAGE_KEYS.pendingRegisterIntent);
      }

      onAuthIntent?.({
        authProvider: method,
        authMode: mode,
        referralCode: cleanRefCode,
        username: cleanUsername,
        displayName: cleanDisplayName,
      });

      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(
          auth,
          targetEmail,
          trimmedPassword
        );
        if (cleanDisplayName) {
          await updateProfile(cred.user, {
            displayName: cleanDisplayName,
          });
        }
      } else {
        await signInWithEmailAndPassword(auth, targetEmail, trimmedPassword);
      }
    } catch (error) {
      setErrorBanner(mapFirebaseAuthError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorBanner(null);

    let cleanRefCode: string | undefined;
    if (mode === 'register') {
      const validated = validateRegisterReferral();
      if (!validated) return;
      cleanRefCode = validated;
    }

    setGoogleSubmitting(true);
    try {
      if (mode === 'register' && cleanRefCode) {
        safeSetStorageItem(STORAGE_KEYS.pendingRefCode, cleanRefCode);
        safeSetStorageItem(STORAGE_KEYS.pendingRegisterIntent, '1');
      } else {
        safeRemoveStorageItem(STORAGE_KEYS.pendingRegisterIntent);
      }

      onAuthIntent?.({
        authProvider: 'google',
        authMode: mode,
        referralCode: cleanRefCode,
      });
      await signInWithPopup(auth, googleProvider);
      setGoogleSubmitting(false);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as {code?: string}).code)
          : '';
      const isTopLevelWindow =
        typeof window !== 'undefined' && window.self === window.top;
      const shouldFallbackToRedirect =
        isTopLevelWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request');

      if (shouldFallbackToRedirect) {
        try {
          window.sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1');
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          try {
            window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
          } catch {
            // Ignore
          }
          setErrorBanner(mapFirebaseAuthError(redirectError));
          setGoogleSubmitting(false);
          return;
        }
      }

      setErrorBanner(mapFirebaseAuthError(error));
      setGoogleSubmitting(false);
    }
  };

  const handleSelectAuthMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorBanner(null);
    if (typeof window !== 'undefined') {
      document
        .getElementById('auth-portal')
        ?.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  };

  const isBusy = submitting || googleSubmitting;

  return (
    <div className="luxury-grid-surface relative flex min-h-dvh w-full flex-col justify-between bg-[#F4F5F7] text-slate-900 dark:bg-[#07090E] dark:text-[#F3F4F6]">
      {/* Subtle Ambient Gold Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(201,162,77,0.12),transparent_65%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(226,188,94,0.09),transparent_65%)]"
      />

      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 sm:h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-3.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0A0E17]/85 sm:px-6 lg:px-10">
        <div className="shrink-0">
          <BossXLogo />
        </div>

        <nav
          aria-label="Navigasi informasi BossX"
          className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          <a
            href="#tentang-bossx"
            className="hover:text-[#9A7426] dark:hover:text-[#E8C76A] transition-colors whitespace-nowrap shrink-0"
          >
            Tentang BossX
          </a>
          <a
            href="#ekosistem"
            className="hover:text-[#9A7426] dark:hover:text-[#E8C76A] transition-colors whitespace-nowrap shrink-0"
          >
            Ekosistem
          </a>
          <a
            href="#cara-kerja"
            className="hover:text-[#9A7426] dark:hover:text-[#E8C76A] transition-colors whitespace-nowrap shrink-0"
          >
            Cara Kerja
          </a>
          <a
            href="#faq"
            className="hover:text-[#9A7426] dark:hover:text-[#E8C76A] transition-colors whitespace-nowrap shrink-0"
          >
            FAQ
          </a>
        </nav>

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

      {/* Main Architectural Split Workspace + Landing Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1160px] flex-1 flex-col items-center px-3.5 pt-4 pb-8 sm:px-6 sm:py-8 lg:px-10 lg:py-12">
        {/* Compact Mobile Quick Anchor Links */}
        <nav
          aria-label="Pintasan informasi BossX seluler"
          className="mb-4 flex w-full items-center gap-4 overflow-x-auto border-b border-slate-200/75 pb-2.5 text-xs font-semibold text-slate-600 dark:border-white/[0.07] dark:text-slate-300 md:hidden"
        >
          <a href="#tentang-bossx" className="shrink-0 whitespace-nowrap hover:text-[#9A7426] dark:hover:text-[#E8C76A]">
            Tentang BossX
          </a>
          <a href="#ekosistem" className="shrink-0 whitespace-nowrap hover:text-[#9A7426] dark:hover:text-[#E8C76A]">
            Ekosistem
          </a>
          <a href="#cara-kerja" className="shrink-0 whitespace-nowrap hover:text-[#9A7426] dark:hover:text-[#E8C76A]">
            Cara Kerja
          </a>
          <a href="#faq" className="shrink-0 whitespace-nowrap hover:text-[#9A7426] dark:hover:text-[#E8C76A]">
            FAQ
          </a>
        </nav>

        <div
          id="auth-portal"
          className="grid w-full grid-cols-1 items-stretch gap-6 md:grid-cols-12 md:gap-7 lg:gap-8"
        >
          {/* Left Luxury Vault Showcase (Tablet & Desktop, or Below Form on Mobile) */}
          <section
            aria-label="Arsitektur BossX Master Access"
            className="order-2 md:order-1 md:col-span-5 lg:col-span-6 relative flex min-h-[260px] sm:min-h-[300px] flex-col justify-between overflow-hidden rounded-3xl border border-[#C9A24D]/35 bg-[#070B12] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.65)]"
          >
            {!heroImageError ? (
              <img
                src={authVaultShowcase}
                alt="Visual arsitektur vault master access BossX"
                onError={() => setHeroImageError(true)}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-85"
              />
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(226,188,94,0.18),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(34,211,238,0.14),transparent_50%),linear-gradient(160deg,#0A0F1B,#05070C)]" />
            )}

            {/* Editorial Contrast Scrim */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#06080D] via-[#06080D]/60 to-[#06080D]/40"
            />

            <div className="relative z-10 flex items-center justify-between p-5 sm:p-6 lg:p-8">
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E8C76A]">
                BossX Protocol
              </span>
              <span className="font-mono text-[11px] font-medium text-cyan-300/90">
                Master Access Suite
              </span>
            </div>

            <div className="relative z-10 space-y-4 sm:space-y-5 p-5 sm:p-6 lg:p-8">
              <h2 className="font-display text-xl sm:text-2xl lg:text-[32px] font-extrabold leading-[1.14] tracking-tight text-white">
                Infrastruktur Validasi{' '}
                <span className="text-[#E8C76A]">Master Access</span> Berstandar
                Institusi.
              </h2>

              <p className="max-w-md text-xs sm:text-sm leading-relaxed text-slate-300">
                Kelola aktivasi node harian, distribusi reward otomatis, pasar
                spot internal, transfer P2P @uid, dan ekosistem komunitas dalam
                satu kokpit terpadu.
              </p>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 border-t border-white/[0.12] pt-4 sm:pt-5">
                <div>
                  <p className="font-mono text-sm sm:text-base font-bold text-[#E8C76A] tabular-nums">
                    60 Detik
                  </p>
                  <p className="mt-0.5 text-[10.5px] sm:text-[11px] text-slate-300">
                    Siklus Auto-Claim
                  </p>
                </div>
                <div>
                  <p className="font-mono text-sm sm:text-base font-bold text-cyan-300 tabular-nums">
                    06:00:00
                  </p>
                  <p className="mt-0.5 text-[10.5px] sm:text-[11px] text-slate-300">
                    Jadwal Sinkron Harian
                  </p>
                </div>
                <div>
                  <p className="font-mono text-sm sm:text-base font-bold text-emerald-400 tabular-nums">
                    5% Bonus
                  </p>
                  <p className="mt-0.5 text-[10.5px] sm:text-[11px] text-slate-300">
                    Referral Access Key
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Right Sovereign Entrance Card */}
          <div className="order-1 md:order-2 md:col-span-7 lg:col-span-6 flex items-center justify-center">
            <div className="bossx-surface-gold w-full max-w-[460px] rounded-3xl p-5 sm:p-7 lg:p-8">
              {/* Card Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
                    Akses Validator
                  </p>
                  <h1 className="mt-1 font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {mode === 'login'
                      ? 'Masuk ke Validator'
                      : 'Daftar Akun Validator'}
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Akses dashboard BossX Master Access menggunakan Username,
                    Email, atau akun Google Anda.
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/12 dark:text-[#E8C76A]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
              </div>

              {/* Login / Register Mode Switch */}
              <div
                role="tablist"
                aria-label="Mode autentikasi"
                className="bossx-well mt-5 sm:mt-6 grid grid-cols-2 gap-1.5 rounded-xl p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => handleModeChange('login')}
                  className={`h-10 rounded-lg font-display text-xs font-semibold transition-all ${
                    mode === 'login'
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-[#162036] dark:text-[#F3D78B]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => handleModeChange('register')}
                  className={`h-10 rounded-lg font-display text-xs font-semibold transition-all ${
                    mode === 'register'
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-[#162036] dark:text-[#F3D78B]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Daftar Akun
                </button>
              </div>

              {/* Error Banner */}
              {errorBanner && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-700 dark:border-rose-400/35 dark:text-rose-300"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p>{errorBanner.message}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Required Active Referral Code on Register (applies to Google, Username, Email) */}
              {mode === 'register' && (
                <div className="mt-4 rounded-2xl border border-[#C9A24D]/35 bg-[#C9A24D]/8 p-3.5 dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/6">
                  <label
                    htmlFor="auth-referral-code"
                    className="mb-1.5 block text-xs font-semibold text-slate-800 dark:text-[#F3D78B]"
                  >
                    Kode Referral Aktif (@uid){' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A7426] dark:text-[#E8C76A]" />
                    <input
                      id="auth-referral-code"
                      type="text"
                      maxLength={25}
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value)}
                      placeholder="Contoh: 001x atau 101x"
                      className="h-11 w-full rounded-xl border border-[#C9A24D]/45 bg-white pr-3.5 pl-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:outline-none dark:border-[#E2BC5E]/35 dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E]"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    Wajib diisi menggunakan @uid validator aktif untuk semua
                    pendaftaran baru (termasuk via Google, Username, atau
                    Email).
                  </p>
                </div>
              )}

              {/* Credential Form */}
              <form
                onSubmit={handleCredentialSubmit}
                className="mt-4 space-y-3.5"
              >
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-display-name"
                      className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nama Lengkap Validator
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="auth-display-name"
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
                )}

                {method === 'username' ? (
                  <div>
                    <label
                      htmlFor="auth-username"
                      className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Username
                    </label>
                    <div className="relative">
                      <AtSign className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="auth-username"
                        type="text"
                        autoComplete="username"
                        maxLength={24}
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="contoh: fery_muliawan"
                        className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#0D1526]"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      3–24 karakter: huruf, angka, atau underscore (_).
                    </p>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Alamat Email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        maxLength={160}
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#0D1526]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        mode === 'register' ? 'new-password' : 'current-password'
                      }
                      minLength={6}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-[#070B13] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#E2BC5E] dark:focus:bg-[#0D1526]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Sembunyikan password' : 'Lihat password'
                      }
                      className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="bossx-btn-gold mt-1 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 font-display text-xs font-bold transition-all disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Memproses...'
                      : mode === 'login'
                        ? `Masuk dengan ${method === 'username' ? 'Username' : 'Email'}`
                        : `Daftar dengan ${method === 'username' ? 'Username' : 'Email'}`}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {/* Divider */}
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" />
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  atau lanjutkan dengan
                </span>
                <div className="h-px flex-1 bg-slate-200/80 dark:bg-white/[0.08]" />
              </div>

              {/* Method Choice: Username vs Email */}
              <div className="mb-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleMethodChange('username')}
                  aria-pressed={method === 'username'}
                  className={`flex h-10 min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                    method === 'username'
                      ? 'border-[#C9A24D] bg-[#C9A24D]/12 text-[#8A691E] dark:border-[#E2BC5E] dark:bg-[#E2BC5E]/15 dark:text-[#F3D78B]'
                      : 'border-slate-200/85 bg-white text-slate-600 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0D1322] dark:text-slate-300 dark:hover:border-white/[0.16]'
                  }`}
                >
                  <AtSign className="h-3.5 w-3.5" />
                  <span>Username</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleMethodChange('email')}
                  aria-pressed={method === 'email'}
                  className={`flex h-10 min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                    method === 'email'
                      ? 'border-cyan-600 bg-cyan-500/12 text-cyan-800 dark:border-[#00E5FF] dark:bg-[#00E5FF]/15 dark:text-[#22D3EE]'
                      : 'border-slate-200/85 bg-white text-slate-600 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0D1322] dark:text-slate-300 dark:hover:border-white/[0.16]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Email</span>
                </button>
              </div>

              {/* Google Sign-In Button */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isBusy}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-4 font-display text-xs font-semibold text-slate-800 hover:border-[#C9A24D]/50 hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#0D1322] dark:text-slate-100 dark:hover:border-[#E2BC5E]/45 dark:hover:bg-[#131C30] transition-colors"
              >
                <svg
                  className="h-4 w-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {googleSubmitting
                    ? 'Menghubungkan Google...'
                    : mode === 'login'
                      ? 'Masuk dengan Google'
                      : 'Daftar dengan Google'}
                </span>
              </button>

              <p className="mt-2.5 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {mode === 'login'
                  ? 'Akun baru (termasuk Google) wajib daftar lewat tab Daftar Akun dengan kode referral aktif.'
                  : 'Pastikan kode referral aktif (@uid) di atas sudah terisi sebelum menekan Daftar dengan Google.'}
              </p>
            </div>
          </div>
        </div>

        {/* Scroll Prompt to Readable Material */}
        <div className="mt-8 flex justify-center">
          <a
            href="#tentang-bossx"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#9A7426] dark:text-slate-400 dark:hover:text-[#E8C76A] transition-colors"
          >
            <span>Pelajari materi &amp; cara kerja BossX Master Access</span>
            <span aria-hidden="true">↓</span>
          </a>
        </div>

        <LandingContentSections onSelectAuthMode={handleSelectAuthMode} />
      </main>

      <footer className="relative z-10 border-t border-slate-200/80 py-6 text-center text-[11px] text-slate-500 dark:border-white/[0.07] dark:text-slate-500">
        BossX Master Access Validator · Autentikasi Terenkripsi Firebase
      </footer>
    </div>
  );
}
