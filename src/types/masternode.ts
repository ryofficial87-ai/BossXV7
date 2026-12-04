import type {NavMenuId} from './navigation';

export type LogLevel = 'info' | 'success' | 'warning' | 'error';

export type LogFilter = 'all' | LogLevel;

export type NotificationCategory =
  | 'claim'
  | 'square_news'
  | 'square_post'
  | 'node_alert'
  | 'p2p'
  | 'referral'
  | 'wallet'
  | 'access_key';

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  timestampMs: number;
  timestampText?: string;
  targetMenu: NavMenuId;
  externalUrl?: string;
  isUrgent?: boolean;
}

export interface EngineLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
}

export type AccessKeyStatus = 'unused' | 'redeemed';

export interface AccessKeyItem {
  id: string;
  code: string;
  stakeAmount: number;
  fee: number;
  status: AccessKeyStatus;
  createdAt: string;
  redeemedAt?: string;
  contractStartedAt?: number | null;
  remainingSeconds?: number;
  hasStarted?: boolean;
  autoClaimSeconds?: number;
  autoClaimCount?: number;
  totalAutoClaimed?: number;
  sessionReward?: number;
}

export interface DailyActivationRecord {
  id: string;
  dateKey: string;
  activatedAtMs: number;
  activatedAtText: string;
  isFirstEver: boolean;
  delaySeconds: number;
  estimatedMissedReward: number;
}

export interface ClaimRecord {
  id: string;
  amount: number;
  claimedAtMs: number;
  claimedAtText: string;
}

export type DepositAsset = 'BOSSX' | 'USDT';

export interface DepositRecord {
  id: string;
  asset: DepositAsset;
  network: string;
  amount: number;
  txHash: string;
  createdAtMs: number;
  createdAtText: string;
  status: 'confirmed';
}

export interface WithdrawalRecord {
  id: string;
  asset: DepositAsset;
  network: string;
  destinationAddress: string;
  amount: number;
  fee: number;
  netAmount: number;
  txHash: string;
  createdAtMs: number;
  createdAtText: string;
  status: 'completed';
}

export type MarketBaseAsset = 'BOSSX' | 'BTC' | 'TRX' | 'SOL' | 'BNB' | 'ETH';

export interface MarketTickerItem {
  pair: string;
  base: MarketBaseAsset;
  quote: 'USDT';
  binanceSymbol: string | null;
  price: number | null;
  change24h: number | null;
  source: 'binance' | 'coingecko' | 'internal';
  note?: string;
}

export interface MarketPricesResponse {
  updatedAtMs: number;
  provider: 'binance' | 'coingecko' | 'partial';
  tickers: MarketTickerItem[];
}

export interface ValidatorDirectoryProfile {
  uid: string;
  validatorUid: string;
  displayName: string;
  photoURL: string;
}

export interface P2PTransferRecord {
  id: string;
  senderUid: string;
  senderValidatorUid: string;
  senderDisplayName: string;
  recipientUid: string;
  recipientValidatorUid: string;
  recipientDisplayName: string;
  asset: 'BOSSX';
  amount: number;
  note: string;
  status: 'sent' | 'claimed';
  createdAtMs: number;
  createdAtText: string;
}

export interface ReferralRecord {
  refereeUid: string;
  refereeValidatorUid: string;
  refereeDisplayName: string;
  referrerUid: string;
  referrerValidatorUid: string;
  referrerDisplayName: string;
  refereeStakeAmount: number;
  rewardBossx: number;
  rewardStatus: 'pending' | 'claimed';
  createdAtMs: number;
  createdAtText: string;
}

export interface ReferralBonusRecord {
  id: string;
  refereeUid: string;
  refereeValidatorUid: string;
  refereeDisplayName: string;
  referrerUid: string;
  referrerValidatorUid: string;
  referrerDisplayName: string;
  slotIndex: number;
  keyId: string;
  keyCode: string;
  stakeAmount: number;
  rewardBossx: number;
  rewardStatus: 'pending' | 'claimed';
  createdAtMs: number;
  createdAtText: string;
}

export interface RegisteredValidatorRecord {
  uid: string;
  validatorUid: string;
  displayName: string;
  username: string;
  email: string;
  authProvider: 'google' | 'email' | 'username';
  createdAtMs: number;
  createdAtText: string;
  referrerUid: string;
  referrerValidatorUid: string;
  referrerDisplayName: string;
  refereeStakeAmount: number;
  accessKeyCount?: number;
  totalBonusBossx?: number;
  isSuspectedSelfReferral?: boolean;
  rewardStatus: 'pending' | 'claimed' | 'none';
}

export type InternalMarketPair = 'BOSSX/USDT' | 'BTC/USDT';
export type MarketOrderSide = 'buy' | 'sell';
export type MarketOrderType = 'market' | 'limit';

export interface MarketOrderRecord {
  id: string;
  pair: InternalMarketPair;
  side: MarketOrderSide;
  orderType: MarketOrderType;
  price: number;
  amount: number;
  totalUsdt: number;
  fee: number;
  feeAsset: 'BOSSX' | 'USDT' | 'BTC';
  createdAtMs: number;
  createdAtText: string;
  status: 'filled';
}

export interface MarketCandlePoint {
  timeMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketOrderBookLevel {
  price: number;
  amount: number;
  total: number;
}

export interface MarketPairDetailResponse {
  symbol: string;
  updatedAtMs: number;
  provider: 'binance' | 'coingecko';
  lastPrice: number | null;
  change24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  quoteVolume24h: number | null;
  bids: MarketOrderBookLevel[];
  asks: MarketOrderBookLevel[];
  candles: MarketCandlePoint[];
}

export type MarketChartTimeframe =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '1d'
  | '3d'
  | '1w';

export type ChartStyleKind = 'candles' | 'hollow' | 'line' | 'heikin';

export type ChartDrawingTool =
  | 'crosshair'
  | 'trendline'
  | 'ray'
  | 'horizontal'
  | 'fibonacci'
  | 'zone'
  | 'ruler';

export interface ChartAnchorPoint {
  timeMs: number;
  price: number;
}

export interface ChartDrawingObject {
  id: string;
  tool: Exclude<ChartDrawingTool, 'crosshair' | 'ruler'>;
  color: string;
  p1: ChartAnchorPoint;
  p2: ChartAnchorPoint;
  createdAtMs: number;
}

export interface AgentTelemetryPayload {
  ownerName: string;
  ownerUid: string;
  currentTimeText: string;
  bossxBalance: number;
  usdtBalance: number;
  accessKey: {
    code: string;
    stakeAmount: number;
    fee: number;
    status: AccessKeyStatus;
    purchasedAt: string;
    redeemedAt: string | null;
  } | null;
  accessKeysCount?: number;
  activeContractsCount?: number;
  activeKeyCode: string | null;
  activeStakeAmount: number;
  rewardPerSecond: number;
  rewardPerMinute: number;
  isRunning: boolean;
  hasStarted: boolean;
  firstPowerOnAtText: string | null;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimCount: number;
  totalAutoClaimed: number;
  lastStoppedAtText: string | null;
  currentDelaySeconds: number;
  currentDelayFormatted: string;
  currentMissedReward: number;
  disciplineMetrics: {
    contractElapsedSeconds: number;
    activeValidationSeconds: number;
    totalDelaySeconds: number;
    efficiencyPercent: number;
    totalMissedReward: number;
    projectedEndReward: number;
    maxTheoreticalReward: number;
  };
  dailyPerformance: {
    totalActivations: number;
    onTimeCount: number;
    lateCount: number;
    bestDay: {
      dateKey: string;
      activatedAtText: string;
      delayFormatted: string;
    } | null;
    worstDay: {
      dateKey: string;
      activatedAtText: string;
      delaySeconds: number;
      delayFormatted: string;
      estimatedMissedReward: number;
    } | null;
  };
  dailyActivations: {
    dateKey: string;
    activatedAtText: string;
    isFirstEver: boolean;
    delaySeconds: number;
    delayFormatted: string;
    estimatedMissedReward: number;
  }[];
  claimHistory: {
    amount: number;
    claimedAtText: string;
  }[];
  totalClaimedAmount: number;
}

export type SquareAssetTag =
  | 'BOSSX'
  | 'BTC'
  | 'ETH'
  | 'BNB'
  | 'SOL'
  | 'TRX'
  | 'GENERAL';

export type SquareSentiment = 'bullish' | 'bearish' | 'neutral';

export type SquareFeedSource = 'binance_official' | 'cointelegraph';

export type SquareFeedCategory =
  | 'New Listing'
  | 'Binance News'
  | 'Activities'
  | 'Delisting'
  | 'Maintenance'
  | 'Global Crypto';

export interface SquareFeedItem {
  id: string;
  source: SquareFeedSource;
  sourceLabel: string;
  category: SquareFeedCategory;
  title: string;
  summary: string;
  url: string;
  publishedAtMs: number;
  assets: Array<Exclude<SquareAssetTag, 'GENERAL'>>;
}

export interface SquareFeedResponse {
  updatedAtMs: number;
  sources: {
    binanceCount: number;
    cryptoNewsCount: number;
  };
  items: SquareFeedItem[];
}

export interface SquarePostRecord {
  id: string;
  authorUid: string;
  authorValidatorUid: string;
  authorDisplayName: string;
  authorPhotoURL: string;
  content: string;
  sentiment: SquareSentiment;
  assetTag: SquareAssetTag;
  visibility: 'public';
  createdAtMs: number;
}

export type ChatChannelId = 'umum' | 'market' | 'node' | 'p2p';

export interface ChatMessageRecord {
  id: string;
  channelId: ChatChannelId;
  authorUid: string;
  authorValidatorUid: string;
  authorDisplayName: string;
  authorPhotoURL: string;
  authorIsOwner: boolean;
  content: string;
  replyToId: string;
  replyToAuthorUid: string;
  replyToSnippet: string;
  visibility: 'public';
  createdAtMs: number;
}

export interface ChatPinRecord {
  channelId: ChatChannelId;
  messageId: string;
  authorValidatorUid: string;
  authorDisplayName: string;
  content: string;
  pinnedByUid: string;
  visibility: 'public';
  updatedAtMs: number;
}
