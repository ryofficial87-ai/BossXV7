import type {User} from 'firebase/auth';
import {
  DEFAULT_FERY_PHOTO_URL,
  USERNAME_PATTERN,
  isSyntheticUsernameEmail,
  type AuthProviderKind,
  type UserProfile,
} from '../types/auth';
import type {
  AccessKeyItem,
  AgentTelemetryPayload,
  ClaimRecord,
  DailyActivationRecord,
  DepositRecord,
  EngineLogEntry,
  LogLevel,
  MarketOrderRecord,
  WithdrawalRecord,
} from '../types/masternode';
import type {NavMenuId} from '../types/navigation';

export const STORAGE_KEYS = {
  theme: 'bossx_theme',
  activeMenu: 'bossx_active_menu',
  pendingRefCode: 'bossx_pending_ref',
  pendingRegisterIntent: 'bossx_pending_register_intent',
} as const;

export const CONTRACT_DURATION_SECONDS = 40_000_000;
export const MAX_ACCESS_KEYS = 5;
export const MONTHLY_REWARD_RATE = 0.15;
export const SECONDS_PER_MONTH = 30 * 24 * 3600; // 2.592.000 detik
export const DEFAULT_BTC_BALANCE = 0;

export interface AuthIntentInfo {
  authProvider: AuthProviderKind;
  authMode?: 'login' | 'register';
  referralCode?: string;
  username?: string;
  displayName?: string;
}

export interface NodeState {
  activeKeyCode: string | null;
  activeStakeAmount: number;
  isRunning: boolean;
  hasStarted: boolean;
  contractStartedAt: number | null;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimCount: number;
  totalAutoClaimed: number;
  usdtBalance: number;
  bossxBalance: number;
  btcBalance: number;
  lastTickAt: number | null;
  lastStoppedAtMs: number | null;
  dailyActivations: DailyActivationRecord[];
  claimHistory: ClaimRecord[];
  depositHistory: DepositRecord[];
  withdrawalHistory: WithdrawalRecord[];
  marketHistory: MarketOrderRecord[];
}

export const DEFAULT_NODE_STATE: NodeState = {
  activeKeyCode: null,
  activeStakeAmount: 0,
  isRunning: false,
  hasStarted: false,
  contractStartedAt: null,
  remainingSeconds: CONTRACT_DURATION_SECONDS,
  sessionReward: 0,
  pendingReward: 0,
  autoClaimSeconds: 60,
  autoClaimCount: 0,
  totalAutoClaimed: 0,
  usdtBalance: 0,
  bossxBalance: 1000,
  btcBalance: DEFAULT_BTC_BALANCE,
  lastTickAt: null,
  lastStoppedAtMs: null,
  dailyActivations: [],
  claimHistory: [],
  depositHistory: [],
  withdrawalHistory: [],
  marketHistory: [],
};

export function normalizeEmailCanonical(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return trimmed;
  let local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const plusIndex = local.indexOf('+');
  if (plusIndex > 0) {
    local = local.slice(0, plusIndex);
  }
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
    return `${local}@gmail.com`;
  }
  return `${local}@${domain}`;
}

export function calculateRewardPerSecond(stakeAmount: number): number {
  if (!Number.isFinite(stakeAmount) || stakeAmount <= 0) return 0;
  return (stakeAmount * MONTHLY_REWARD_RATE) / SECONDS_PER_MONTH;
}

export function computeContractRemainingSeconds(
  contractStartedAt: number | null,
  nowMs: number
): number {
  if (contractStartedAt === null) return CONTRACT_DURATION_SECONDS;
  const elapsed = Math.max(0, Math.floor((nowMs - contractStartedAt) / 1000));
  return Math.max(0, CONTRACT_DURATION_SECONDS - elapsed);
}

export function getKeyRemainingSeconds(
  key: AccessKeyItem,
  nowMs: number = Date.now()
): number {
  if (key.status !== 'redeemed') return CONTRACT_DURATION_SECONDS;
  if (
    key.hasStarted &&
    typeof key.contractStartedAt === 'number' &&
    key.contractStartedAt > 0
  ) {
    return computeContractRemainingSeconds(key.contractStartedAt, nowMs);
  }
  if (typeof key.remainingSeconds === 'number' && Number.isFinite(key.remainingSeconds)) {
    return Math.max(
      0,
      Math.min(CONTRACT_DURATION_SECONDS, Math.floor(key.remainingSeconds))
    );
  }
  return CONTRACT_DURATION_SECONDS;
}

export function isKeyContractActive(
  key: AccessKeyItem,
  nowMs: number = Date.now()
): boolean {
  return key.status === 'redeemed' && getKeyRemainingSeconds(key, nowMs) > 0;
}

export function refreshAccessKeysRemaining(
  keys: AccessKeyItem[],
  nowMs: number = Date.now()
): AccessKeyItem[] {
  return keys.map((key) => {
    if (key.status !== 'redeemed') {
      return {
        ...key,
        contractStartedAt: null,
        hasStarted: false,
        remainingSeconds: CONTRACT_DURATION_SECONDS,
      };
    }
    const rem = getKeyRemainingSeconds(key, nowMs);
    return {
      ...key,
      contractStartedAt:
        typeof key.contractStartedAt === 'number' && key.contractStartedAt > 0
          ? key.contractStartedAt
          : null,
      hasStarted: Boolean(key.hasStarted),
      remainingSeconds: rem,
    };
  });
}

export function summarizeAccessKeys(
  keys: AccessKeyItem[],
  nowMs: number = Date.now()
): {
  redeemedKeys: AccessKeyItem[];
  activeKeys: AccessKeyItem[];
  expiredKeys: AccessKeyItem[];
  unusedKeys: AccessKeyItem[];
  totalActiveStake: number;
  totalRedeemedStake: number;
  totalRewardPerSecond: number;
  maxRemainingSeconds: number;
  latestRedeemedCode: string | null;
  anyHasStarted: boolean;
  earliestStartedAt: number | null;
} {
  const refreshed = refreshAccessKeysRemaining(keys, nowMs);
  const redeemedKeys = refreshed.filter((k) => k.status === 'redeemed');
  const unusedKeys = refreshed.filter((k) => k.status !== 'redeemed');
  const activeKeys = redeemedKeys.filter(
    (k) => (k.remainingSeconds ?? CONTRACT_DURATION_SECONDS) > 0
  );
  const expiredKeys = redeemedKeys.filter(
    (k) => (k.remainingSeconds ?? CONTRACT_DURATION_SECONDS) <= 0
  );
  const totalActiveStake = activeKeys.reduce(
    (sum, k) => sum + (Number.isFinite(k.stakeAmount) ? k.stakeAmount : 0),
    0
  );
  const totalRedeemedStake = redeemedKeys.reduce(
    (sum, k) => sum + (Number.isFinite(k.stakeAmount) ? k.stakeAmount : 0),
    0
  );
  const totalRewardPerSecond = activeKeys.reduce(
    (sum, k) => sum + calculateRewardPerSecond(k.stakeAmount),
    0
  );
  const maxRemainingSeconds =
    activeKeys.length > 0
      ? Math.max(...activeKeys.map((k) => k.remainingSeconds ?? CONTRACT_DURATION_SECONDS))
      : redeemedKeys.length > 0
        ? 0
        : CONTRACT_DURATION_SECONDS;
  const latestSource =
    activeKeys[activeKeys.length - 1] ?? redeemedKeys[redeemedKeys.length - 1] ?? null;
  const startedTimes = redeemedKeys
    .map((k) => k.contractStartedAt)
    .filter((v): v is number => typeof v === 'number' && v > 0);

  return {
    redeemedKeys,
    activeKeys,
    expiredKeys,
    unusedKeys,
    totalActiveStake: Number(totalActiveStake.toFixed(8)),
    totalRedeemedStake: Number(totalRedeemedStake.toFixed(8)),
    totalRewardPerSecond,
    maxRemainingSeconds,
    latestRedeemedCode: latestSource?.code ?? null,
    anyHasStarted: redeemedKeys.some((k) => Boolean(k.hasStarted)),
    earliestStartedAt: startedTimes.length > 0 ? Math.min(...startedTimes) : null,
  };
}

export function findFirstSixAmAfter(
  startMs: number,
  endMs: number
): number | null {
  const candidate = new Date(startMs);
  candidate.setHours(6, 0, 0, 0);
  if (candidate.getTime() <= startMs) {
    candidate.setDate(candidate.getDate() + 1);
  }
  const sixAmMs = candidate.getTime();
  return sixAmMs <= endMs ? sixAmMs : null;
}

export function formatLogTimestamp(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

export function formatDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDelayDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  if (clamped === 0) return '0 dtk (Tepat waktu)';
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0) parts.push(`${minutes} mnt`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} dtk`);
  return parts.join(' ');
}

export function parseLogTimeToMs(text: string): number {
  if (!text) return Date.now();
  const isoCandidate = text.includes('T') ? text : text.replace(' ', 'T');
  const parsed = Date.parse(isoCandidate);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export function sanitizeHttpUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.toString();
    }
  } catch {
    // Reject invalid or non-HTTP(S) URLs
  }
  return '';
}

export function createLogEntry(
  level: LogLevel,
  message: string,
  atDate: Date = new Date()
): EngineLogEntry {
  return {
    id: `${atDate.getTime()}-${getRandomHex(6)}`,
    timestamp: formatLogTimestamp(atDate),
    level,
    message,
  };
}

export function getDefaultLogs(): EngineLogEntry[] {
  return [
    createLogEntry(
      'info',
      'BossX Master Access Validator siap · saldo virtual 1000 BossX'
    ),
    createLogEntry(
      'info',
      'Kontrak 40.000.000 detik berjalan terus sejak Power ON pertama · auto-stop harian pukul 06:00:00.'
    ),
  ];
}

export function safeGetStorageItem(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetStorageItem(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted WebView storage errors
  }
}

export function safeRemoveStorageItem(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore restricted WebView storage errors
  }
}

export function getInitialTheme(): 'dark' | 'light' {
  const saved = safeGetStorageItem(STORAGE_KEYS.theme);
  return saved === 'light' ? 'light' : 'dark';
}

export function getInitialMenu(): NavMenuId {
  const saved = safeGetStorageItem(STORAGE_KEYS.activeMenu);
  if (
    saved === 'accesskey' ||
    saved === 'deposit' ||
    saved === 'withdrawal' ||
    saved === 'p2p' ||
    saved === 'market' ||
    saved === 'square' ||
    saved === 'chatroom' ||
    saved === 'referral' ||
    saved === 'setting'
  ) {
    return saved;
  }
  return 'dashboard';
}

export function buildFallbackProfile(
  firebaseUser: User,
  intent?: AuthIntentInfo | null,
  preferredTheme: 'dark' | 'light' = 'dark'
): UserProfile {
  const rawEmail = (firebaseUser.email ?? '').trim().slice(0, 160);
  const isSynthetic = isSyntheticUsernameEmail(rawEmail);
  const extractedUsername = isSynthetic
    ? rawEmail.split('@')[0]?.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32) ?? ''
    : '';
  const cleanIntentUsername = (intent?.username ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32);

  const username = cleanIntentUsername || extractedUsername;
  const authProvider: AuthProviderKind =
    intent?.authProvider ??
    (firebaseUser.providerData.some((p) => p.providerId === 'google.com')
      ? 'google'
      : isSynthetic
        ? 'username'
        : 'email');

  const normalizedEmail = rawEmail.toLowerCase();
  const isFeryAccount =
    normalizedEmail === 'muliawan.yee@gmail.com' ||
    normalizedEmail === 'mercuryyee@gmail.com' ||
    (firebaseUser.displayName ?? '').toLowerCase().includes('fery muliawan') ||
    (intent?.displayName ?? '').toLowerCase().includes('fery muliawan');

  const isPrimaryOwnerAccount =
    isFeryAccount || normalizedEmail === 'bossx.yee@gmail.com';

  const resolvedName = (
    intent?.displayName ||
    firebaseUser.displayName ||
    (username ? username : rawEmail.split('@')[0]) ||
    'Validator BossX'
  )
    .trim()
    .slice(0, 80);

  const resolvedPhoto = sanitizeHttpUrl(
    firebaseUser.photoURL || (isFeryAccount ? DEFAULT_FERY_PHOTO_URL : '')
  );

  const rawUidSlug = firebaseUser.uid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 6);
  const validatorUid = isPrimaryOwnerAccount
    ? '001x'
    : (rawUidSlug || 'bx01').toLowerCase();

  return {
    uid: firebaseUser.uid,
    displayName: resolvedName || 'Validator BossX',
    username: USERNAME_PATTERN.test(username) || username === '' ? username : '',
    email: rawEmail,
    photoURL: resolvedPhoto,
    authProvider,
    validatorUid,
    theme: preferredTheme,
  };
}

export function buildCriticalStateFingerprint(
  state: NodeState,
  keys: AccessKeyItem[],
  logs: EngineLogEntry[]
): string {
  return [
    state.activeKeyCode ?? '',
    state.activeStakeAmount.toFixed(4),
    state.isRunning ? '1' : '0',
    state.hasStarted ? '1' : '0',
    state.contractStartedAt ?? 0,
    state.pendingReward.toFixed(8),
    state.autoClaimCount,
    state.totalAutoClaimed.toFixed(8),
    state.usdtBalance.toFixed(4),
    state.bossxBalance.toFixed(8),
    state.btcBalance.toFixed(8),
    state.lastStoppedAtMs ?? 0,
    state.dailyActivations.length,
    state.claimHistory.length,
    state.depositHistory.length,
    state.withdrawalHistory.length,
    state.marketHistory.length,
    keys
      .map(
        (k) =>
          `${k.id}:${k.status}:${k.hasStarted ? 1 : 0}:${k.contractStartedAt ?? 0}:${k.autoClaimCount ?? 0}`
      )
      .join(','),
    logs.length === 0 ? 'empty' : 'haslogs',
  ].join('|');
}

export function serializeMasternodeState(
  ownerId: string,
  nodeState: NodeState,
  accessKeys: AccessKeyItem[],
  logs: EngineLogEntry[]
) {
  const nowMs = Date.now();
  const normalizedKeys = refreshAccessKeysRemaining(
    accessKeys.slice(0, MAX_ACCESS_KEYS),
    nowMs
  ).map((key) => ({
    id: key.id,
    code: key.code,
    stakeAmount: Math.max(0, Number(key.stakeAmount) || 0),
    fee: Math.max(0, Number(key.fee) || 0),
    status: key.status,
    createdAt: key.createdAt,
    ...(key.redeemedAt ? {redeemedAt: key.redeemedAt} : {}),
    contractStartedAt:
      typeof key.contractStartedAt === 'number' && key.contractStartedAt > 0
        ? Math.floor(key.contractStartedAt)
        : null,
    remainingSeconds:
      typeof key.remainingSeconds === 'number'
        ? Math.max(0, Math.min(CONTRACT_DURATION_SECONDS, Math.floor(key.remainingSeconds)))
        : CONTRACT_DURATION_SECONDS,
    hasStarted: Boolean(key.hasStarted),
    autoClaimSeconds:
      typeof key.autoClaimSeconds === 'number' && key.autoClaimSeconds > 0
        ? Math.min(60, Math.max(1, Math.floor(key.autoClaimSeconds)))
        : 60,
    autoClaimCount:
      typeof key.autoClaimCount === 'number' && key.autoClaimCount >= 0
        ? Math.floor(key.autoClaimCount)
        : 0,
    totalAutoClaimed:
      typeof key.totalAutoClaimed === 'number' && key.totalAutoClaimed >= 0
        ? Number(key.totalAutoClaimed.toFixed(10))
        : 0,
    sessionReward:
      typeof key.sessionReward === 'number' && key.sessionReward >= 0
        ? Number(key.sessionReward.toFixed(10))
        : 0,
  }));

  const summary = summarizeAccessKeys(normalizedKeys, nowMs);
  const contractStartedAt =
    summary.earliestStartedAt !== null && summary.earliestStartedAt > 0
      ? Math.floor(summary.earliestStartedAt)
      : nodeState.contractStartedAt !== null && nodeState.contractStartedAt > 0
        ? Math.floor(nodeState.contractStartedAt)
        : 0;
  const remainingSeconds =
    summary.redeemedKeys.length > 0
      ? summary.maxRemainingSeconds
      : contractStartedAt > 0
        ? computeContractRemainingSeconds(contractStartedAt, nowMs)
        : Math.min(
            CONTRACT_DURATION_SECONDS,
            Math.max(0, Math.floor(nodeState.remainingSeconds))
          );

  const activeStakeAmount =
    summary.redeemedKeys.length > 0
      ? summary.totalActiveStake
      : Math.max(0, Number(nodeState.activeStakeAmount) || 0);
  const activeKeyCode =
    summary.latestRedeemedCode ?? (nodeState.activeKeyCode ?? '').slice(0, 64);

  return {
    ownerId,
    activeKeyCode: activeKeyCode.slice(0, 64),
    activeStakeAmount,
    isRunning: Boolean(nodeState.isRunning && remainingSeconds > 0),
    hasStarted: Boolean(summary.anyHasStarted || nodeState.hasStarted),
    contractStartedAt,
    remainingSeconds,
    sessionReward: Math.max(0, Number(nodeState.sessionReward) || 0),
    pendingReward: Math.max(0, Number(nodeState.pendingReward) || 0),
    autoClaimSeconds: Math.min(
      60,
      Math.max(0, Number(nodeState.autoClaimSeconds) || 0)
    ),
    autoClaimCount: Math.max(0, Math.floor(Number(nodeState.autoClaimCount) || 0)),
    totalAutoClaimed: Math.max(0, Number(nodeState.totalAutoClaimed) || 0),
    usdtBalance: Math.max(0, Number(nodeState.usdtBalance) || 0),
    bossxBalance: Math.max(0, Number(nodeState.bossxBalance) || 0),
    btcBalance: Math.max(0, Number(nodeState.btcBalance) || 0),
    btcResetApplied: true,
    lastTickAt:
      nodeState.lastTickAt !== null && nodeState.lastTickAt > 0
        ? Math.floor(nodeState.lastTickAt)
        : 0,
    lastStoppedAtMs:
      nodeState.lastStoppedAtMs !== null && nodeState.lastStoppedAtMs > 0
        ? Math.floor(nodeState.lastStoppedAtMs)
        : 0,
    dailyActivations: nodeState.dailyActivations.slice(-90),
    claimHistory: nodeState.claimHistory.slice(-100),
    accessKeys: normalizedKeys,
    logs: logs.slice(-120),
    depositHistory: nodeState.depositHistory.slice(-100),
    withdrawalHistory: nodeState.withdrawalHistory.slice(-100),
    marketHistory: nodeState.marketHistory.slice(-100),
  };
}

export function deserializeMasternodeState(data: Record<string, unknown>): {
  nodeState: NodeState;
  accessKeys: AccessKeyItem[];
  logs: EngineLogEntry[];
} {
  const nowMs = Date.now();
  const contractStartedAtRaw =
    typeof data.contractStartedAt === 'number' && data.contractStartedAt > 0
      ? data.contractStartedAt
      : null;
  const legacyRemainingSeconds =
    contractStartedAtRaw !== null
      ? computeContractRemainingSeconds(contractStartedAtRaw, nowMs)
      : typeof data.remainingSeconds === 'number' && data.remainingSeconds >= 0
        ? Math.min(CONTRACT_DURATION_SECONDS, data.remainingSeconds)
        : CONTRACT_DURATION_SECONDS;

  const activeKeyRaw =
    typeof data.activeKeyCode === 'string' && data.activeKeyCode.trim() !== ''
      ? data.activeKeyCode
      : null;
  const legacyHasStarted = Boolean(data.hasStarted);

  const rawAccessKeys = Array.isArray(data.accessKeys)
    ? (data.accessKeys as AccessKeyItem[]).slice(0, MAX_ACCESS_KEYS)
    : [];

  const legacyAutoClaimSeconds =
    typeof data.autoClaimSeconds === 'number' && data.autoClaimSeconds > 0
      ? Math.min(60, Math.max(1, Math.floor(data.autoClaimSeconds)))
      : 60;
  const legacyAutoClaimCount =
    typeof data.autoClaimCount === 'number' && data.autoClaimCount >= 0
      ? Math.floor(data.autoClaimCount)
      : 0;
  const legacyTotalAutoClaimed =
    typeof data.totalAutoClaimed === 'number' && data.totalAutoClaimed >= 0
      ? data.totalAutoClaimed
      : 0;
  const legacySessionReward =
    typeof data.sessionReward === 'number' && data.sessionReward >= 0
      ? data.sessionReward
      : 0;

  // Backward-compatible hydration for legacy docs that lacked per-key contract or auto-claim fields
  const contractHydratedKeys = refreshAccessKeysRemaining(
    rawAccessKeys.map((item) => {
      if (item.status !== 'redeemed') {
        return {
          ...item,
          contractStartedAt: null,
          hasStarted: false,
          remainingSeconds: CONTRACT_DURATION_SECONDS,
          autoClaimSeconds: 60,
          autoClaimCount: 0,
          totalAutoClaimed: 0,
          sessionReward: 0,
        };
      }
      const hasExplicitPerKeyFields =
        typeof item.hasStarted === 'boolean' ||
        typeof item.contractStartedAt === 'number' ||
        typeof item.remainingSeconds === 'number';
      if (hasExplicitPerKeyFields) {
        return item;
      }
      return {
        ...item,
        contractStartedAt: contractStartedAtRaw,
        hasStarted: legacyHasStarted,
        remainingSeconds: legacyRemainingSeconds,
      };
    }),
    nowMs
  );

  const startedRedeemedForHydration = contractHydratedKeys.filter(
    (item) => item.status === 'redeemed' && item.hasStarted
  );
  const needsPerKeyAutoClaimMigration =
    startedRedeemedForHydration.length > 0 &&
    startedRedeemedForHydration.every(
      (item) =>
        typeof item.autoClaimCount !== 'number' &&
        typeof item.totalAutoClaimed !== 'number'
    );

  const totalHydrationWeight = needsPerKeyAutoClaimMigration
    ? startedRedeemedForHydration.reduce((sum, item) => {
        const rate = calculateRewardPerSecond(item.stakeAmount);
        const ageSec =
          typeof item.contractStartedAt === 'number' && item.contractStartedAt > 0
            ? Math.max(1, Math.floor((nowMs - item.contractStartedAt) / 1000))
            : 1;
        return sum + rate * ageSec;
      }, 0)
    : 0;
  const totalActiveRateForSession = needsPerKeyAutoClaimMigration
    ? startedRedeemedForHydration.reduce((sum, item) => {
        const rem = item.remainingSeconds ?? CONTRACT_DURATION_SECONDS;
        return rem > 0 ? sum + calculateRewardPerSecond(item.stakeAmount) : sum;
      }, 0)
    : 0;

  const hydratedKeys = contractHydratedKeys.map((item) => {
    if (item.status !== 'redeemed') return item;
    if (!item.hasStarted) {
      return {
        ...item,
        autoClaimSeconds:
          typeof item.autoClaimSeconds === 'number' ? item.autoClaimSeconds : 60,
        autoClaimCount:
          typeof item.autoClaimCount === 'number' ? item.autoClaimCount : 0,
        totalAutoClaimed:
          typeof item.totalAutoClaimed === 'number' ? item.totalAutoClaimed : 0,
        sessionReward:
          typeof item.sessionReward === 'number' ? item.sessionReward : 0,
      };
    }

    if (!needsPerKeyAutoClaimMigration) {
      return {
        ...item,
        autoClaimSeconds:
          typeof item.autoClaimSeconds === 'number' && item.autoClaimSeconds > 0
            ? Math.min(60, Math.max(1, Math.floor(item.autoClaimSeconds)))
            : 60,
        autoClaimCount:
          typeof item.autoClaimCount === 'number' && item.autoClaimCount >= 0
            ? Math.floor(item.autoClaimCount)
            : 0,
        totalAutoClaimed:
          typeof item.totalAutoClaimed === 'number' && item.totalAutoClaimed >= 0
            ? item.totalAutoClaimed
            : 0,
        sessionReward:
          typeof item.sessionReward === 'number' && item.sessionReward >= 0
            ? item.sessionReward
            : 0,
      };
    }

    if (startedRedeemedForHydration.length === 1) {
      return {
        ...item,
        autoClaimSeconds: legacyAutoClaimSeconds,
        autoClaimCount: legacyAutoClaimCount,
        totalAutoClaimed: legacyTotalAutoClaimed,
        sessionReward: legacySessionReward,
      };
    }

    const rate = calculateRewardPerSecond(item.stakeAmount);
    const ageSec =
      typeof item.contractStartedAt === 'number' && item.contractStartedAt > 0
        ? Math.max(1, Math.floor((nowMs - item.contractStartedAt) / 1000))
        : 1;
    const shareTotal =
      totalHydrationWeight > 0
        ? Number(((legacyTotalAutoClaimed * rate * ageSec) / totalHydrationWeight).toFixed(10))
        : 0;
    const estimatedCycles =
      rate > 0 ? Math.max(0, Math.round(shareTotal / (60 * rate))) : 0;
    const rem = item.remainingSeconds ?? CONTRACT_DURATION_SECONDS;
    const shareSession =
      rem > 0 && totalActiveRateForSession > 0
        ? Number(((legacySessionReward * rate) / totalActiveRateForSession).toFixed(10))
        : 0;
    return {
      ...item,
      autoClaimSeconds: legacyAutoClaimSeconds,
      autoClaimCount: estimatedCycles,
      totalAutoClaimed: shareTotal,
      sessionReward: shareSession,
    };
  });

  const activeHydratedCountdowns = hydratedKeys
    .filter(
      (k) =>
        k.status === 'redeemed' &&
        k.hasStarted &&
        (k.remainingSeconds ?? CONTRACT_DURATION_SECONDS) > 0
    )
    .map((k) =>
      typeof k.autoClaimSeconds === 'number' && k.autoClaimSeconds > 0
        ? Math.min(60, Math.max(1, Math.floor(k.autoClaimSeconds)))
        : 60
    );
  const syncedHydratedAutoSec =
    activeHydratedCountdowns.length > 0
      ? Math.min(...activeHydratedCountdowns)
      : legacyAutoClaimSeconds;

  const syncedHydratedKeys = hydratedKeys.map((k) => {
    if (
      k.status === 'redeemed' &&
      k.hasStarted &&
      (k.remainingSeconds ?? CONTRACT_DURATION_SECONDS) > 0
    ) {
      return {
        ...k,
        autoClaimSeconds: syncedHydratedAutoSec,
      };
    }
    return k;
  });

  const summary = summarizeAccessKeys(syncedHydratedKeys, nowMs);
  const remainingSeconds =
    summary.redeemedKeys.length > 0
      ? summary.maxRemainingSeconds
      : legacyRemainingSeconds;
  const activeStakeAmount =
    summary.redeemedKeys.length > 0
      ? summary.totalActiveStake
      : typeof data.activeStakeAmount === 'number' && data.activeStakeAmount >= 0
        ? data.activeStakeAmount
        : 0;
  const effectiveActiveKeyCode = summary.latestRedeemedCode ?? activeKeyRaw;
  const effectiveContractStartedAt =
    summary.earliestStartedAt ?? contractStartedAtRaw;
  const effectiveHasStarted =
    summary.redeemedKeys.length > 0 ? summary.anyHasStarted : legacyHasStarted;

  const marketHistory = Array.isArray(data.marketHistory)
    ? (data.marketHistory as MarketOrderRecord[])
    : [];

  const btcResetDone = data.btcResetApplied === true;

  return {
    nodeState: {
      activeKeyCode: effectiveActiveKeyCode,
      activeStakeAmount,
      isRunning: remainingSeconds > 0 ? Boolean(data.isRunning) : false,
      hasStarted: effectiveHasStarted,
      contractStartedAt: effectiveContractStartedAt,
      remainingSeconds,
      sessionReward:
        typeof data.sessionReward === 'number' && data.sessionReward >= 0
          ? data.sessionReward
          : 0,
      pendingReward:
        typeof data.pendingReward === 'number' && data.pendingReward >= 0
          ? data.pendingReward
          : 0,
      autoClaimSeconds:
        activeHydratedCountdowns.length > 0
          ? syncedHydratedAutoSec
          : typeof data.autoClaimSeconds === 'number' && data.autoClaimSeconds > 0
            ? Math.min(60, data.autoClaimSeconds)
            : 60,
      autoClaimCount:
        typeof data.autoClaimCount === 'number' && data.autoClaimCount >= 0
          ? data.autoClaimCount
          : 0,
      totalAutoClaimed:
        typeof data.totalAutoClaimed === 'number' && data.totalAutoClaimed >= 0
          ? data.totalAutoClaimed
          : 0,
      usdtBalance:
        typeof data.usdtBalance === 'number' && data.usdtBalance >= 0
          ? data.usdtBalance
          : 0,
      bossxBalance:
        typeof data.bossxBalance === 'number' && data.bossxBalance >= 0
          ? data.bossxBalance
          : 1000,
      btcBalance: !btcResetDone
        ? 0
        : typeof data.btcBalance === 'number' &&
            Number.isFinite(data.btcBalance) &&
            data.btcBalance >= 0
          ? data.btcBalance
          : DEFAULT_BTC_BALANCE,
      lastTickAt:
        typeof data.lastTickAt === 'number' && data.lastTickAt > 0
          ? data.lastTickAt
          : null,
      lastStoppedAtMs:
        typeof data.lastStoppedAtMs === 'number' && data.lastStoppedAtMs > 0
          ? data.lastStoppedAtMs
          : null,
      dailyActivations: Array.isArray(data.dailyActivations)
        ? (data.dailyActivations as DailyActivationRecord[])
        : [],
      claimHistory: Array.isArray(data.claimHistory)
        ? (data.claimHistory as ClaimRecord[])
        : [],
      depositHistory: Array.isArray(data.depositHistory)
        ? (data.depositHistory as DepositRecord[])
        : [],
      withdrawalHistory: Array.isArray(data.withdrawalHistory)
        ? (data.withdrawalHistory as WithdrawalRecord[])
        : [],
      marketHistory,
    },
    accessKeys: syncedHydratedKeys,
    logs:
      Array.isArray(data.logs) && data.logs.length > 0
        ? (data.logs as EngineLogEntry[]).map((entry) => ({
            ...entry,
            message: entry.message.replace(
              /\s*·\s*reward 15%\/bulan \(30 hari\)/gi,
              ''
            ),
          }))
        : getDefaultLogs(),
  };
}

export function advanceRewardSecondsWithRate(
  prev: {
    sessionReward: number;
    pendingReward: number;
    autoClaimSeconds: number;
  },
  elapsedSeconds: number,
  rewardRate: number
): {
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimedCycles: number;
  autoClaimedTotal: number;
} {
  const effectiveSeconds = Math.max(0, elapsedSeconds);

  if (effectiveSeconds <= 0) {
    return {
      sessionReward: prev.sessionReward,
      pendingReward: prev.pendingReward,
      autoClaimSeconds: prev.autoClaimSeconds,
      autoClaimedCycles: 0,
      autoClaimedTotal: 0,
    };
  }

  let sessionReward = prev.sessionReward;
  let pendingReward = prev.pendingReward;
  let autoClaimSeconds = prev.autoClaimSeconds;
  let autoClaimedCycles = 0;
  let autoClaimedTotal = 0;

  if (effectiveSeconds < autoClaimSeconds) {
    sessionReward += effectiveSeconds * rewardRate;
    autoClaimSeconds -= effectiveSeconds;
  } else {
    const firstBatch = sessionReward + autoClaimSeconds * rewardRate;
    pendingReward += firstBatch;
    autoClaimedCycles += 1;
    autoClaimedTotal += firstBatch;

    const leftover = effectiveSeconds - autoClaimSeconds;
    const fullCycles = Math.floor(leftover / 60);
    const tailSeconds = leftover % 60;

    if (fullCycles > 0) {
      const batchAmount = fullCycles * 60 * rewardRate;
      pendingReward += batchAmount;
      autoClaimedCycles += fullCycles;
      autoClaimedTotal += batchAmount;
    }

    sessionReward = tailSeconds * rewardRate;
    autoClaimSeconds = 60 - tailSeconds;
  }

  return {
    sessionReward: Number(sessionReward.toFixed(10)),
    pendingReward: Number(pendingReward.toFixed(10)),
    autoClaimSeconds,
    autoClaimedCycles,
    autoClaimedTotal: Number(autoClaimedTotal.toFixed(10)),
  };
}

export function advanceRewardSeconds(
  prev: NodeState,
  elapsedSeconds: number
): {
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimedCycles: number;
  autoClaimedTotal: number;
} {
  return advanceRewardSecondsWithRate(
    prev,
    elapsedSeconds,
    calculateRewardPerSecond(prev.activeStakeAmount)
  );
}

export interface KeyAutoClaimBreakdown {
  keyId: string;
  slotNumber: number;
  code: string;
  stakeAmount: number;
  amount: number;
  prevAutoClaimCount: number;
  newAutoClaimCount: number;
  cycles: number;
  keyTotalAutoClaimed: number;
  completedAtMs: number;
}

export function flushKeysSessionToPending(keys: AccessKeyItem[]): AccessKeyItem[] {
  return keys.map((k) => {
    if (k.status !== 'redeemed') return k;
    const pendingSession =
      typeof k.sessionReward === 'number' && k.sessionReward > 0
        ? k.sessionReward
        : 0;
    return {
      ...k,
      sessionReward: 0,
      autoClaimSeconds: 60,
      totalAutoClaimed: Number(
        ((k.totalAutoClaimed ?? 0) + pendingSession).toFixed(10)
      ),
    };
  });
}

export function advanceMultiKeyRewardSeconds(params: {
  prev: Pick<
    NodeState,
    | 'sessionReward'
    | 'pendingReward'
    | 'autoClaimSeconds'
    | 'autoClaimCount'
    | 'totalAutoClaimed'
    | 'activeStakeAmount'
    | 'activeKeyCode'
  >;
  keys: AccessKeyItem[];
  fromMs: number;
  toMs: number;
}): {
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimedCycles: number;
  autoClaimedTotal: number;
  expiredFlushedTotal: number;
  keyBreakdowns: KeyAutoClaimBreakdown[];
  updatedKeys: AccessKeyItem[];
} {
  const {prev, keys, fromMs, toMs} = params;
  const refreshedAtToMs = refreshAccessKeysRemaining(keys, toMs);
  const totalElapsed = Math.max(0, Math.floor((toMs - fromMs) / 1000));
  if (totalElapsed <= 0) {
    return {
      sessionReward: prev.sessionReward,
      pendingReward: prev.pendingReward,
      autoClaimSeconds: prev.autoClaimSeconds,
      autoClaimedCycles: 0,
      autoClaimedTotal: 0,
      expiredFlushedTotal: 0,
      keyBreakdowns: [],
      updatedKeys: refreshedAtToMs,
    };
  }

  const redeemedKeys = refreshedAtToMs.filter((k) => k.status === 'redeemed');
  const slotNumberMap = new Map<string, number>();
  redeemedKeys.forEach((k, idx) => {
    slotNumberMap.set(k.id, idx + 1);
  });

  const startedRedeemed = redeemedKeys.filter(
    (k) =>
      k.hasStarted &&
      typeof k.contractStartedAt === 'number' &&
      k.contractStartedAt > 0
  );

  // Fallback for legacy single-key state without per-key metadata
  if (startedRedeemed.length === 0) {
    const legacyRate = calculateRewardPerSecond(prev.activeStakeAmount);
    const legacyResult = advanceRewardSecondsWithRate(
      prev,
      totalElapsed,
      legacyRate
    );
    const prevCycleCount = Math.max(0, Math.floor(prev.autoClaimCount || 0));
    const newCycleCount = prevCycleCount + legacyResult.autoClaimedCycles;
    const keyTotal = Number(
      (prev.totalAutoClaimed + legacyResult.autoClaimedTotal).toFixed(10)
    );
    const prevAutoSec =
      prev.autoClaimSeconds > 0 ? Math.min(60, prev.autoClaimSeconds) : 60;
    const completedAtMs =
      legacyResult.autoClaimedCycles > 0
        ? Math.min(
            toMs,
            fromMs +
              (prevAutoSec + (legacyResult.autoClaimedCycles - 1) * 60) * 1000
          )
        : toMs;
    const keyBreakdowns: KeyAutoClaimBreakdown[] =
      legacyResult.autoClaimedCycles > 0 && legacyResult.autoClaimedTotal > 0
        ? [
            {
              keyId: 'legacy-key-1',
              slotNumber: 1,
              code: prev.activeKeyCode ?? 'KEY-1',
              stakeAmount: prev.activeStakeAmount,
              amount: legacyResult.autoClaimedTotal,
              prevAutoClaimCount: prevCycleCount,
              newAutoClaimCount: newCycleCount,
              cycles: legacyResult.autoClaimedCycles,
              keyTotalAutoClaimed: keyTotal,
              completedAtMs,
            },
          ]
        : [];
    return {
      ...legacyResult,
      expiredFlushedTotal: 0,
      keyBreakdowns,
      updatedKeys: refreshedAtToMs,
    };
  }

  let nextSessionReward = 0;
  let addedToPendingFromCycles = 0;
  let expiredFlushedTotal = 0;
  let totalCyclesCompleted = 0;
  const activeCountdowns: number[] = [];
  const keyBreakdowns: KeyAutoClaimBreakdown[] = [];

  const updatedKeys = refreshedAtToMs.map((k) => {
    if (
      k.status !== 'redeemed' ||
      !k.hasStarted ||
      typeof k.contractStartedAt !== 'number' ||
      k.contractStartedAt <= 0
    ) {
      return k;
    }

    const contractEndMs =
      k.contractStartedAt + CONTRACT_DURATION_SECONDS * 1000;
    const activeStartMs = Math.max(fromMs, k.contractStartedAt);
    const activeEndMs = Math.min(toMs, contractEndMs);
    const keyElapsed =
      activeEndMs > activeStartMs
        ? Math.floor((activeEndMs - activeStartMs) / 1000)
        : 0;

    const prevKeySession =
      typeof k.sessionReward === 'number' && k.sessionReward >= 0
        ? k.sessionReward
        : 0;
    const prevKeyAutoSec =
      typeof k.autoClaimSeconds === 'number' && k.autoClaimSeconds > 0
        ? Math.min(60, Math.max(1, Math.floor(k.autoClaimSeconds)))
        : 60;
    const prevKeyCount =
      typeof k.autoClaimCount === 'number' && k.autoClaimCount >= 0
        ? Math.floor(k.autoClaimCount)
        : 0;
    const prevKeyTotal =
      typeof k.totalAutoClaimed === 'number' && k.totalAutoClaimed >= 0
        ? k.totalAutoClaimed
        : 0;

    const keyRate = calculateRewardPerSecond(k.stakeAmount);
    const step = advanceRewardSecondsWithRate(
      {
        sessionReward: prevKeySession,
        pendingReward: 0,
        autoClaimSeconds: prevKeyAutoSec,
      },
      keyElapsed,
      keyRate
    );

    const newKeyCount = prevKeyCount + step.autoClaimedCycles;
    let nextKeyTotal = Number(
      (prevKeyTotal + step.autoClaimedTotal).toFixed(10)
    );
    let nextKeySession = step.sessionReward;
    let nextKeyAutoSec = step.autoClaimSeconds;

    addedToPendingFromCycles = Number(
      (addedToPendingFromCycles + step.autoClaimedTotal).toFixed(10)
    );
    totalCyclesCompleted += step.autoClaimedCycles;

    if (step.autoClaimedCycles > 0 && step.autoClaimedTotal > 0) {
      const completedAtMs = Math.min(
        activeEndMs,
        activeStartMs +
          (prevKeyAutoSec + (step.autoClaimedCycles - 1) * 60) * 1000
      );
      keyBreakdowns.push({
        keyId: k.id,
        slotNumber: slotNumberMap.get(k.id) ?? 1,
        code: k.code,
        stakeAmount: k.stakeAmount,
        amount: step.autoClaimedTotal,
        prevAutoClaimCount: prevKeyCount,
        newAutoClaimCount: newKeyCount,
        cycles: step.autoClaimedCycles,
        keyTotalAutoClaimed: nextKeyTotal,
        completedAtMs,
      });
    }

    const isContractExpired =
      (k.remainingSeconds ?? computeContractRemainingSeconds(k.contractStartedAt, toMs)) <= 0;

    if (isContractExpired) {
      if (nextKeySession > 0) {
        expiredFlushedTotal = Number(
          (expiredFlushedTotal + nextKeySession).toFixed(10)
        );
        nextKeyTotal = Number((nextKeyTotal + nextKeySession).toFixed(10));
        nextKeySession = 0;
      }
      nextKeyAutoSec = 60;
    } else {
      nextSessionReward = Number((nextSessionReward + nextKeySession).toFixed(10));
      activeCountdowns.push(nextKeyAutoSec);
    }

    return {
      ...k,
      sessionReward: nextKeySession,
      autoClaimSeconds: nextKeyAutoSec,
      autoClaimCount: newKeyCount,
      totalAutoClaimed: nextKeyTotal,
    };
  });

  keyBreakdowns.sort(
    (a, b) => a.completedAtMs - b.completedAtMs || a.slotNumber - b.slotNumber
  );

  const nextAutoClaimSeconds =
    activeCountdowns.length > 0 ? Math.min(...activeCountdowns) : 60;

  return {
    sessionReward: nextSessionReward,
    pendingReward: Number(
      (prev.pendingReward + addedToPendingFromCycles + expiredFlushedTotal).toFixed(10)
    ),
    autoClaimSeconds: nextAutoClaimSeconds,
    autoClaimedCycles: totalCyclesCompleted,
    autoClaimedTotal: addedToPendingFromCycles,
    expiredFlushedTotal,
    keyBreakdowns,
    updatedKeys,
  };
}

function secureRandomInt(maxExclusive: number): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    while (true) {
      cryptoObj.getRandomValues(buf);
      if (buf[0] < limit) {
        return buf[0] % maxExclusive;
      }
    }
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function getRandomHex(length: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[secureRandomInt(chars.length)];
  }
  return out;
}

export function generateAccessKeyCode(length = 25): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += chars[secureRandomInt(chars.length)];
  }
  return code;
}

export function buildAgentTelemetry(params: {
  nodeState: NodeState;
  accessKeys: AccessKeyItem[];
  activeRewardPerSecond: number;
  profile: UserProfile | null;
}): AgentTelemetryPayload {
  const {nodeState, accessKeys, activeRewardPerSecond, profile} = params;
  const now = new Date();
  const nowMs = now.getTime();
  const primaryKey = accessKeys[0] ?? null;

  let currentDelaySeconds = 0;
  if (
    !nodeState.isRunning &&
    nodeState.hasStarted &&
    nodeState.remainingSeconds > 0 &&
    nodeState.lastStoppedAtMs !== null
  ) {
    if (nowMs > nodeState.lastStoppedAtMs + 1000) {
      currentDelaySeconds = Math.max(
        0,
        Math.floor((nowMs - nodeState.lastStoppedAtMs) / 1000)
      );
    }
  }

  const totalClaimedAmount = nodeState.claimHistory.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  const pastDelaySeconds = nodeState.dailyActivations.reduce(
    (sum, item) => sum + item.delaySeconds,
    0
  );
  const pastMissedReward = nodeState.dailyActivations.reduce(
    (sum, item) => sum + item.estimatedMissedReward,
    0
  );
  const contractElapsedSeconds = nodeState.hasStarted
    ? Math.max(0, CONTRACT_DURATION_SECONDS - nodeState.remainingSeconds)
    : 0;
  const totalDelaySeconds = pastDelaySeconds + currentDelaySeconds;
  const activeValidationSeconds = Math.max(
    0,
    contractElapsedSeconds - totalDelaySeconds
  );
  const efficiencyPercent =
    contractElapsedSeconds > 0
      ? Math.min(100, (activeValidationSeconds / contractElapsedSeconds) * 100)
      : 100;
  const currentMissedReward = currentDelaySeconds * activeRewardPerSecond;
  const totalMissedReward = pastMissedReward + currentMissedReward;
  const earnedSoFar = nodeState.totalAutoClaimed + nodeState.sessionReward;
  const projectedEndReward =
    earnedSoFar + nodeState.remainingSeconds * activeRewardPerSecond;
  const maxTheoreticalReward = CONTRACT_DURATION_SECONDS * activeRewardPerSecond;

  const totalActivations = nodeState.dailyActivations.length;
  const onTimeCount = nodeState.dailyActivations.filter(
    (item) => item.delaySeconds === 0
  ).length;
  const lateCount = totalActivations - onTimeCount;

  const sortedBest = [...nodeState.dailyActivations].sort(
    (a, b) => a.delaySeconds - b.delaySeconds || a.activatedAtMs - b.activatedAtMs
  );
  const sortedWorst = [...nodeState.dailyActivations].sort(
    (a, b) => b.delaySeconds - a.delaySeconds || b.activatedAtMs - a.activatedAtMs
  );
  const bestItem = sortedBest[0] ?? null;
  const worstItem = sortedWorst[0] ?? null;

  const summary = summarizeAccessKeys(accessKeys, nowMs);

  return {
    ownerName: profile?.displayName ?? 'Validator BossX',
    ownerUid: profile?.validatorUid ?? '001x',
    currentTimeText: formatLogTimestamp(now),
    bossxBalance: nodeState.bossxBalance,
    usdtBalance: nodeState.usdtBalance,
    accessKey: primaryKey
      ? {
          code: primaryKey.code,
          stakeAmount: primaryKey.stakeAmount,
          fee: primaryKey.fee,
          status: primaryKey.status,
          purchasedAt: primaryKey.createdAt,
          redeemedAt: primaryKey.redeemedAt ?? null,
        }
      : null,
    accessKeysCount: accessKeys.length,
    activeContractsCount: summary.activeKeys.length,
    activeKeyCode: nodeState.activeKeyCode,
    activeStakeAmount: nodeState.activeStakeAmount,
    rewardPerSecond: activeRewardPerSecond,
    rewardPerMinute: activeRewardPerSecond * 60,
    isRunning: nodeState.isRunning,
    hasStarted: nodeState.hasStarted,
    firstPowerOnAtText:
      nodeState.contractStartedAt !== null
        ? formatLogTimestamp(new Date(nodeState.contractStartedAt))
        : null,
    remainingSeconds: nodeState.remainingSeconds,
    sessionReward: nodeState.sessionReward,
    pendingReward: nodeState.pendingReward,
    autoClaimSeconds: nodeState.autoClaimSeconds,
    autoClaimCount: nodeState.autoClaimCount,
    totalAutoClaimed: nodeState.totalAutoClaimed,
    lastStoppedAtText:
      nodeState.lastStoppedAtMs !== null
        ? formatLogTimestamp(new Date(nodeState.lastStoppedAtMs))
        : null,
    currentDelaySeconds,
    currentDelayFormatted: formatDelayDuration(currentDelaySeconds),
    currentMissedReward,
    disciplineMetrics: {
      contractElapsedSeconds,
      activeValidationSeconds,
      totalDelaySeconds,
      efficiencyPercent,
      totalMissedReward,
      projectedEndReward,
      maxTheoreticalReward,
    },
    dailyPerformance: {
      totalActivations,
      onTimeCount,
      lateCount,
      bestDay: bestItem
        ? {
            dateKey: bestItem.dateKey,
            activatedAtText: bestItem.activatedAtText,
            delayFormatted: formatDelayDuration(bestItem.delaySeconds),
          }
        : null,
      worstDay: worstItem
        ? {
            dateKey: worstItem.dateKey,
            activatedAtText: worstItem.activatedAtText,
            delaySeconds: worstItem.delaySeconds,
            delayFormatted: formatDelayDuration(worstItem.delaySeconds),
            estimatedMissedReward: worstItem.estimatedMissedReward,
          }
        : null,
    },
    dailyActivations: nodeState.dailyActivations.map((item) => ({
      dateKey: item.dateKey,
      activatedAtText: item.activatedAtText,
      isFirstEver: item.isFirstEver,
      delaySeconds: item.delaySeconds,
      delayFormatted: formatDelayDuration(item.delaySeconds),
      estimatedMissedReward: item.estimatedMissedReward,
    })),
    claimHistory: nodeState.claimHistory.map((item) => ({
      amount: item.amount,
      claimedAtText: item.claimedAtText,
    })),
    totalClaimedAmount,
  };
}
