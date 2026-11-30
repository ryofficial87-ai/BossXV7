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
} as const;

export const CONTRACT_DURATION_SECONDS = 40_000_000;
export const MONTHLY_REWARD_RATE = 0.15;
export const SECONDS_PER_MONTH = 30 * 24 * 3600; // 2.592.000 detik
export const DEFAULT_BTC_BALANCE = 3.0315414;

export interface AuthIntentInfo {
  authProvider: AuthProviderKind;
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

export function serializeMasternodeState(
  ownerId: string,
  nodeState: NodeState,
  accessKeys: AccessKeyItem[],
  logs: EngineLogEntry[]
) {
  const contractStartedAt =
    nodeState.contractStartedAt !== null && nodeState.contractStartedAt > 0
      ? Math.floor(nodeState.contractStartedAt)
      : 0;
  const remainingSeconds =
    contractStartedAt > 0
      ? computeContractRemainingSeconds(contractStartedAt, Date.now())
      : Math.min(
          CONTRACT_DURATION_SECONDS,
          Math.max(0, Math.floor(nodeState.remainingSeconds))
        );

  return {
    ownerId,
    activeKeyCode: (nodeState.activeKeyCode ?? '').slice(0, 64),
    activeStakeAmount: Math.max(0, Number(nodeState.activeStakeAmount) || 0),
    isRunning: Boolean(nodeState.isRunning && remainingSeconds > 0),
    hasStarted: Boolean(nodeState.hasStarted),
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
    accessKeys: accessKeys.slice(-10),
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
  const contractStartedAtRaw =
    typeof data.contractStartedAt === 'number' && data.contractStartedAt > 0
      ? data.contractStartedAt
      : null;
  const remainingSeconds =
    contractStartedAtRaw !== null
      ? computeContractRemainingSeconds(contractStartedAtRaw, Date.now())
      : typeof data.remainingSeconds === 'number' && data.remainingSeconds >= 0
        ? Math.min(CONTRACT_DURATION_SECONDS, data.remainingSeconds)
        : CONTRACT_DURATION_SECONDS;

  const activeKeyRaw =
    typeof data.activeKeyCode === 'string' && data.activeKeyCode.trim() !== ''
      ? data.activeKeyCode
      : null;

  const marketHistory = Array.isArray(data.marketHistory)
    ? (data.marketHistory as MarketOrderRecord[])
    : [];

  return {
    nodeState: {
      activeKeyCode: activeKeyRaw,
      activeStakeAmount:
        typeof data.activeStakeAmount === 'number' && data.activeStakeAmount >= 0
          ? data.activeStakeAmount
          : 0,
      isRunning: remainingSeconds > 0 ? Boolean(data.isRunning) : false,
      hasStarted: Boolean(data.hasStarted),
      contractStartedAt: contractStartedAtRaw,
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
        typeof data.autoClaimSeconds === 'number' && data.autoClaimSeconds > 0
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
      btcBalance:
        typeof data.btcBalance === 'number' &&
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
    accessKeys: Array.isArray(data.accessKeys)
      ? (data.accessKeys as AccessKeyItem[])
      : [],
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
  const effectiveSeconds = Math.max(0, elapsedSeconds);
  const rewardRate = calculateRewardPerSecond(prev.activeStakeAmount);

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
