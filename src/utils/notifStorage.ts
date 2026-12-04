import type {NotificationBellItem} from '../components/NotificationBell';
import type {
  AccessKeyItem,
  AppNotificationItem,
  P2PTransferRecord,
  ReferralBonusRecord,
  ReferralRecord,
  SquareFeedItem,
  SquarePostRecord,
} from '../types/masternode';
import {
  formatLogTimestamp,
  parseLogTimeToMs,
  type NodeState,
} from './masternodeEngine';

export interface PersistedNotifPrefs {
  readIds: string[];
  clearedBeforeMs: number;
  knownNewsIds: string[];
  newsInitialized: boolean;
  newsNotifVersion?: number;
  discoveredNewsAt: Record<string, number>;
}

export const EMPTY_NOTIF_PREFS: PersistedNotifPrefs = {
  readIds: [],
  clearedBeforeMs: 0,
  knownNewsIds: [],
  newsInitialized: false,
  newsNotifVersion: 1,
  discoveredNewsAt: {},
};

function getNotifStorageKey(uid: string): string {
  return `bossx_notif_state_${uid}`;
}

export function sanitizeDiscoveredNewsAt(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(
      (entry): entry is [string, number] =>
        typeof entry[0] === 'string' &&
        typeof entry[1] === 'number' &&
        Number.isFinite(entry[1]) &&
        entry[1] > 0
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120);
  return Object.fromEntries(entries);
}

export function loadNotifPrefs(uid: string): PersistedNotifPrefs {
  if (typeof window === 'undefined' || !uid) return EMPTY_NOTIF_PREFS;
  try {
    const raw = window.localStorage.getItem(getNotifStorageKey(uid));
    if (!raw) return EMPTY_NOTIF_PREFS;
    const parsed = JSON.parse(raw) as Partial<PersistedNotifPrefs>;
    return {
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((x): x is string => typeof x === 'string').slice(-350)
        : [],
      clearedBeforeMs:
        typeof parsed.clearedBeforeMs === 'number' &&
        Number.isFinite(parsed.clearedBeforeMs)
          ? parsed.clearedBeforeMs
          : 0,
      knownNewsIds: Array.isArray(parsed.knownNewsIds)
        ? parsed.knownNewsIds
            .filter((x): x is string => typeof x === 'string')
            .slice(-250)
        : [],
      newsInitialized: Boolean(parsed.newsInitialized),
      newsNotifVersion:
        typeof parsed.newsNotifVersion === 'number' &&
        Number.isFinite(parsed.newsNotifVersion)
          ? parsed.newsNotifVersion
          : 1,
      discoveredNewsAt: sanitizeDiscoveredNewsAt(parsed.discoveredNewsAt),
    };
  } catch {
    return EMPTY_NOTIF_PREFS;
  }
}

export function saveNotifPrefs(uid: string, prefs: PersistedNotifPrefs): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      getNotifStorageKey(uid),
      JSON.stringify({
        readIds: prefs.readIds.slice(-350),
        clearedBeforeMs: prefs.clearedBeforeMs,
        knownNewsIds: prefs.knownNewsIds.slice(-250),
        newsInitialized: prefs.newsInitialized,
        newsNotifVersion: prefs.newsNotifVersion ?? 2,
        discoveredNewsAt: sanitizeDiscoveredNewsAt(prefs.discoveredNewsAt),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function buildAppNotifications(params: {
  currentUid: string | null;
  hasProactiveAlert: boolean;
  nodeState: Pick<
    NodeState,
    | 'lastStoppedAtMs'
    | 'claimHistory'
    | 'isRunning'
    | 'pendingReward'
    | 'depositHistory'
    | 'withdrawalHistory'
    | 'marketHistory'
  >;
  accessKeys: AccessKeyItem[];
  squareFeedItems: SquareFeedItem[];
  squarePosts: SquarePostRecord[];
  p2pTransfers: P2PTransferRecord[];
  invitedReferrals: ReferralRecord[];
  referralBonuses?: ReferralBonusRecord[];
  notifPrefs: PersistedNotifPrefs;
}): NotificationBellItem[] {
  const {
    currentUid,
    hasProactiveAlert,
    nodeState,
    accessKeys,
    squareFeedItems,
    squarePosts,
    p2pTransfers,
    invitedReferrals,
    referralBonuses = [],
    notifPrefs,
  } = params;

  const items: AppNotificationItem[] = [];

  if (hasProactiveAlert && nodeState.lastStoppedAtMs !== null) {
    items.push({
      id: `node-autostop-${nodeState.lastStoppedAtMs}`,
      category: 'node_alert',
      title: 'Master Access Auto-Stop · Perlu Power ON',
      message: `Node berhenti otomatis pada ${formatLogTimestamp(new Date(nodeState.lastStoppedAtMs))}. Klik Power ON untuk mencegah keterlambatan reward.`,
      timestampMs: nodeState.lastStoppedAtMs,
      targetMenu: 'dashboard',
      isUrgent: true,
    });
  }

  for (const claim of nodeState.claimHistory) {
    items.push({
      id: `claim-${claim.id}`,
      category: 'claim',
      title: 'Claim Reward ke Wallet Berhasil',
      message: `+${claim.amount.toFixed(6)} BossX dipindahkan dari Pending Reward ke saldo My Wallet.`,
      timestampMs: claim.claimedAtMs,
      timestampText: claim.claimedAtText,
      targetMenu: 'dashboard',
    });
  }

  if (
    !nodeState.isRunning &&
    nodeState.pendingReward >= 0.01 &&
    nodeState.lastStoppedAtMs !== null
  ) {
    items.push({
      id: `pending-claim-${nodeState.lastStoppedAtMs}`,
      category: 'claim',
      title: 'Pending Reward Siap Diklaim',
      message: `Tersedia ${nodeState.pendingReward.toFixed(6)} BossX di Reward Validasi. Klik Claim to Wallet di Dashboard.`,
      timestampMs: nodeState.lastStoppedAtMs + 1,
      targetMenu: 'dashboard',
    });
  }

  const eligibleNews = squareFeedItems
    .filter((news, idx) => idx < 45 || Boolean(notifPrefs.discoveredNewsAt[news.id]))
    .slice(0, 45);
  for (const news of eligibleNews) {
    items.push({
      id: `sqnews-${news.id}`,
      category: 'square_news',
      title: news.title,
      message: `${news.sourceLabel} · ${news.category}${news.assets.length > 0 ? ` · ${news.assets.map((a) => `$${a}`).join(' ')}` : ''}`,
      timestampMs: news.publishedAtMs,
      targetMenu: 'square',
      externalUrl: news.url,
    });
  }

  for (const post of squarePosts.slice(0, 10)) {
    const isMine = currentUid === post.authorUid;
    items.push({
      id: `sqpost-${post.id}`,
      category: 'square_post',
      title: isMine
        ? 'Postingan BossX News Anda Terbit'
        : `Diskusi Baru dari ${post.authorDisplayName}`,
      message: `${post.assetTag !== 'GENERAL' ? `$${post.assetTag} · ` : ''}${post.content}`,
      timestampMs: post.createdAtMs,
      targetMenu: 'square',
    });
  }

  for (const tx of p2pTransfers.slice(0, 15)) {
    if (currentUid && tx.recipientUid === currentUid) {
      items.push({
        id: `p2p-in-${tx.id}`,
        category: 'p2p',
        title: 'Transfer P2P BOSSX Diterima',
        message: `+${tx.amount.toFixed(4)} BOSSX diterima dari ${tx.senderDisplayName} (@${tx.senderValidatorUid})${tx.note ? ` · "${tx.note}"` : ''}.`,
        timestampMs: tx.createdAtMs,
        targetMenu: 'p2p',
      });
    }
  }

  for (const refItem of invitedReferrals.slice(0, 15)) {
    if (refItem.rewardStatus === 'pending' && refItem.rewardBossx > 0) {
      items.push({
        id: `ref-ready-${refItem.refereeUid}-${refItem.rewardBossx}`,
        category: 'referral',
        title: 'Bonus Referral 5% Siap Diklaim',
        message: `${refItem.refereeDisplayName} (@${refItem.refereeValidatorUid}) membeli Access Key #1 (${refItem.refereeStakeAmount} BossX) · Klaim +${refItem.rewardBossx.toFixed(4)} BossX sekarang.`,
        timestampMs: refItem.createdAtMs,
        targetMenu: 'referral',
      });
    } else {
      items.push({
        id: `ref-join-${refItem.refereeUid}-${refItem.rewardStatus}`,
        category: 'referral',
        title:
          refItem.rewardStatus === 'claimed'
            ? 'Bonus Referral 5% Telah Diklaim'
            : 'Validator Baru Bergabung via Referral',
        message:
          refItem.rewardStatus === 'claimed'
            ? `+${refItem.rewardBossx.toFixed(4)} BossX dari @${refItem.refereeValidatorUid} sudah masuk ke My Wallet.`
            : `${refItem.refereeDisplayName} (@${refItem.refereeValidatorUid}) menautkan kode referral Anda.`,
        timestampMs: refItem.createdAtMs,
        targetMenu: 'referral',
      });
    }
  }

  for (const bonus of referralBonuses.slice(0, 20)) {
    const keyNum = bonus.slotIndex + 1;
    if (bonus.rewardStatus === 'pending' && bonus.rewardBossx > 0) {
      items.push({
        id: `refbonus-ready-${bonus.id}`,
        category: 'referral',
        title: `Bonus Referral 5% Access Key #${keyNum} Siap Diklaim`,
        message: `${bonus.refereeDisplayName} (@${bonus.refereeValidatorUid}) membeli Access Key #${keyNum} (${bonus.stakeAmount} BossX) · Klaim +${bonus.rewardBossx.toFixed(4)} BossX.`,
        timestampMs: bonus.createdAtMs,
        targetMenu: 'referral',
      });
    } else if (bonus.rewardStatus === 'claimed') {
      items.push({
        id: `refbonus-claimed-${bonus.id}`,
        category: 'referral',
        title: `Bonus Access Key #${keyNum} Telah Diklaim`,
        message: `+${bonus.rewardBossx.toFixed(4)} BossX dari @${bonus.refereeValidatorUid} (Key #${keyNum}) masuk ke My Wallet.`,
        timestampMs: bonus.createdAtMs,
        targetMenu: 'referral',
      });
    }
  }

  for (const keyItem of accessKeys) {
    items.push({
      id: `key-${keyItem.id}-${keyItem.status}`,
      category: 'access_key',
      title:
        keyItem.status === 'redeemed'
          ? 'Access Key Diaktifkan'
          : 'Access Key Siap Di-Redeem',
      message:
        keyItem.status === 'redeemed'
          ? `Access Key (${keyItem.stakeAmount.toFixed(0)} BossX) aktif pada node validator Anda.`
          : `Access Key senilai ${keyItem.stakeAmount.toFixed(0)} BossX siap di-redeem di Dashboard.`,
      timestampMs: parseLogTimeToMs(keyItem.redeemedAt ?? keyItem.createdAt),
      targetMenu: keyItem.status === 'redeemed' ? 'dashboard' : 'accesskey',
    });
  }

  for (const dep of nodeState.depositHistory.slice(0, 10)) {
    items.push({
      id: `dep-${dep.id}`,
      category: 'wallet',
      title: `Deposit ${dep.asset} Dikonfirmasi`,
      message: `+${dep.amount.toFixed(4)} ${dep.asset} (${dep.network}) berhasil masuk ke saldo akun.`,
      timestampMs: dep.createdAtMs,
      targetMenu: 'deposit',
    });
  }

  for (const wd of nodeState.withdrawalHistory.slice(-10)) {
    items.push({
      id: `wd-${wd.id}`,
      category: 'wallet',
      title: `Withdrawal ${wd.asset} Selesai`,
      message: `${wd.amount.toFixed(4)} ${wd.asset} (${wd.network}) dikirim ke ${wd.destinationAddress.slice(0, 8)}...${wd.destinationAddress.slice(-6)}.`,
      timestampMs: wd.createdAtMs,
      targetMenu: 'withdrawal',
    });
  }

  for (const ord of nodeState.marketHistory.slice(0, 10)) {
    items.push({
      id: `mkt-${ord.id}`,
      category: 'wallet',
      title: `Order Market ${ord.side === 'buy' ? 'Beli' : 'Jual'} Terisi`,
      message: `${ord.amount.toFixed(4)} ${ord.pair} @ $${ord.price.toLocaleString('en-US', {maximumFractionDigits: 4})} (${ord.totalUsdt.toFixed(2)} USDT).`,
      timestampMs: ord.createdAtMs,
      targetMenu: 'market',
    });
  }

  const readSet = new Set(notifPrefs.readIds);
  const getSortMs = (item: AppNotificationItem) => {
    if (item.category === 'square_news' && item.id.startsWith('sqnews-')) {
      const rawNewsId = item.id.slice('sqnews-'.length);
      const discoveredAt = notifPrefs.discoveredNewsAt[rawNewsId] ?? 0;
      return Math.max(item.timestampMs, discoveredAt);
    }
    return item.timestampMs;
  };

  return items
    .filter((item) => item.isUrgent || getSortMs(item) > notifPrefs.clearedBeforeMs)
    .sort((a, b) => {
      if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
      return getSortMs(b) - getSortMs(a);
    })
    .slice(0, 75)
    .map((item) => ({
      ...item,
      isRead: readSet.has(item.id),
    }));
}
