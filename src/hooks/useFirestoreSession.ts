import {onAuthStateChanged, signOut, type User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import {OperationType, auth, db, handleFirestoreError} from '../firebase';
import type {UserProfile} from '../types/auth';
import type {
  AccessKeyItem,
  EngineLogEntry,
  LogLevel,
  P2PTransferRecord,
  ReferralRecord,
  SquareAssetTag,
  SquarePostRecord,
  SquareSentiment,
  ValidatorDirectoryProfile,
} from '../types/masternode';
import {
  DEFAULT_NODE_STATE,
  STORAGE_KEYS,
  buildFallbackProfile,
  deserializeMasternodeState,
  formatLogTimestamp,
  getDefaultLogs,
  getInitialTheme,
  getRandomHex,
  safeGetStorageItem,
  safeRemoveStorageItem,
  safeSetStorageItem,
  sanitizeHttpUrl,
  serializeMasternodeState,
  type AuthIntentInfo,
  type NodeState,
} from '../utils/masternodeEngine';

function isPrimaryOwnerEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return (
    normalized === 'bossx.yee@gmail.com' ||
    normalized === 'muliawan.yee@gmail.com'
  );
}

function buildPersistableSignature(
  payload: ReturnType<typeof serializeMasternodeState>
): string {
  const {
    remainingSeconds: _rem,
    lastTickAt: _tick,
    ...rest
  } = payload;
  void _rem;
  void _tick;
  return JSON.stringify(rest);
}

function buildCriticalSignature(
  nodeState: NodeState,
  accessKeys: AccessKeyItem[]
): string {
  return JSON.stringify({
    isRunning: nodeState.isRunning,
    hasStarted: nodeState.hasStarted,
    activeKeyCode: nodeState.activeKeyCode,
    activeStakeAmount: nodeState.activeStakeAmount,
    bossxBalance: nodeState.bossxBalance,
    usdtBalance: nodeState.usdtBalance,
    btcBalance: nodeState.btcBalance,
    pendingReward: nodeState.pendingReward,
    accessKeysCount: accessKeys.length,
    claimsCount: nodeState.claimHistory.length,
    marketCount: nodeState.marketHistory.length,
    withdrawalsCount: nodeState.withdrawalHistory.length,
    depositsCount: nodeState.depositHistory.length,
  });
}

interface UseFirestoreSessionOptions {
  nodeState: NodeState;
  setNodeState: Dispatch<SetStateAction<NodeState>>;
  accessKeys: AccessKeyItem[];
  setAccessKeys: Dispatch<SetStateAction<AccessKeyItem[]>>;
  logs: EngineLogEntry[];
  setLogs: Dispatch<SetStateAction<EngineLogEntry[]>>;
  nodeStateRef: MutableRefObject<NodeState>;
  accessKeysRef: MutableRefObject<AccessKeyItem[]>;
  logsRef: MutableRefObject<EngineLogEntry[]>;
  appendLog: (level: LogLevel, message: string, atDate?: Date) => void;
  showToast: (message: string) => void;
}

export function useFirestoreSession({
  nodeState,
  setNodeState,
  accessKeys,
  setAccessKeys,
  logs,
  setLogs,
  nodeStateRef,
  accessKeysRef,
  logsRef,
  appendLog,
  showToast,
}: UseFirestoreSessionOptions) {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [cloudDataLoaded, setCloudDataLoaded] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [p2pTransfers, setP2pTransfers] = useState<P2PTransferRecord[]>([]);
  const [myUpline, setMyUpline] = useState<ReferralRecord | null>(null);
  const [invitedReferrals, setInvitedReferrals] = useState<ReferralRecord[]>([]);
  const [referralLoaded, setReferralLoaded] = useState(false);
  const [squarePosts, setSquarePosts] = useState<SquarePostRecord[]>([]);

  const authIntentRef = useRef<AuthIntentInfo | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const masternodeDocExistsRef = useRef(false);
  const lastSavedTimestampRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');
  const prevCriticalSignatureRef = useRef<string>('');
  const isPersistingRef = useRef(false);
  const claimingTransferIdsRef = useRef<Set<string>>(new Set());
  const autoBoundRefAttemptedRef = useRef(false);
  const myUplineRef = useRef<ReferralRecord | null>(null);
  myUplineRef.current = myUpline;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawRef = params.get('ref');
    if (rawRef) {
      const normalized = rawRef
        .trim()
        .replace(/^@+/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_\-]/g, '')
        .slice(0, 24);
      if (normalized) {
        safeSetStorageItem(STORAGE_KEYS.pendingRefCode, normalized);
      }
      params.delete('ref');
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    safeSetStorageItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setCurrentUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        lastSyncedSignatureRef.current = '';
        prevCriticalSignatureRef.current = '';
        setUserProfile(null);
        setCloudDataLoaded(false);
        masternodeDocExistsRef.current = false;
        claimingTransferIdsRef.current.clear();
        autoBoundRefAttemptedRef.current = false;
        setNodeState(DEFAULT_NODE_STATE);
        setAccessKeys([]);
        setLogs(getDefaultLogs());
        setP2pTransfers([]);
        setMyUpline(null);
        setInvitedReferrals([]);
        setReferralLoaded(false);
        setSquarePosts([]);
      }
    });
    return () => unsubscribe();
  }, [setAccessKeys, setLogs, setNodeState]);

  useEffect(() => {
    if (!authReady || !currentUser) return;

    let cancelled = false;
    const uid = currentUser.uid;
    const userDocPath = `users/${uid}`;
    const stateDocPath = `masternodeStates/${uid}`;
    const userRef = doc(db, 'users', uid);
    const stateRef = doc(db, 'masternodeStates', uid);

    let unsubUser: (() => void) | null = null;
    let unsubState: (() => void) | null = null;
    let unsubSentP2P: (() => void) | null = null;
    let unsubReceivedP2P: (() => void) | null = null;
    let unsubMyUpline: (() => void) | null = null;
    let unsubInvitedReferrals: (() => void) | null = null;
    let unsubSquarePosts: (() => void) | null = null;
    let sentTransfersMap = new Map<string, P2PTransferRecord>();
    let receivedTransfersMap = new Map<string, P2PTransferRecord>();

    const parseReferralSnapshot = (
      docId: string,
      data: Record<string, unknown>
    ): ReferralRecord => {
      const createdAtMs =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : Date.now();
      return {
        refereeUid: typeof data.refereeUid === 'string' ? data.refereeUid : docId,
        refereeValidatorUid:
          typeof data.refereeValidatorUid === 'string'
            ? data.refereeValidatorUid
            : '',
        refereeDisplayName:
          typeof data.refereeDisplayName === 'string'
            ? data.refereeDisplayName
            : 'Validator BossX',
        referrerUid:
          typeof data.referrerUid === 'string' ? data.referrerUid : '',
        referrerValidatorUid:
          typeof data.referrerValidatorUid === 'string'
            ? data.referrerValidatorUid
            : '',
        referrerDisplayName:
          typeof data.referrerDisplayName === 'string'
            ? data.referrerDisplayName
            : 'Validator BossX',
        refereeStakeAmount:
          typeof data.refereeStakeAmount === 'number'
            ? data.refereeStakeAmount
            : 0,
        rewardBossx:
          typeof data.rewardBossx === 'number' ? data.rewardBossx : 0,
        rewardStatus: data.rewardStatus === 'claimed' ? 'claimed' : 'pending',
        createdAtMs,
        createdAtText: formatLogTimestamp(new Date(createdAtMs)),
      };
    };

    const syncMergedTransfers = () => {
      const merged = new Map<string, P2PTransferRecord>([
        ...sentTransfersMap,
        ...receivedTransfersMap,
      ]);
      setP2pTransfers(
        Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs)
      );
    };

    const parseTransferSnapshot = (
      docId: string,
      data: Record<string, unknown>
    ): P2PTransferRecord => {
      const createdAtMs =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : Date.now();
      return {
        id: typeof data.id === 'string' ? data.id : docId,
        senderUid: typeof data.senderUid === 'string' ? data.senderUid : '',
        senderValidatorUid:
          typeof data.senderValidatorUid === 'string'
            ? data.senderValidatorUid
            : '001x',
        senderDisplayName:
          typeof data.senderDisplayName === 'string'
            ? data.senderDisplayName
            : 'Validator BossX',
        recipientUid:
          typeof data.recipientUid === 'string' ? data.recipientUid : '',
        recipientValidatorUid:
          typeof data.recipientValidatorUid === 'string'
            ? data.recipientValidatorUid
            : '',
        recipientDisplayName:
          typeof data.recipientDisplayName === 'string'
            ? data.recipientDisplayName
            : 'Validator BossX',
        asset: 'BOSSX',
        amount: typeof data.amount === 'number' ? data.amount : 0,
        note: typeof data.note === 'string' ? data.note : '',
        status: data.status === 'claimed' ? 'claimed' : 'sent',
        createdAtMs,
        createdAtText: formatLogTimestamp(new Date(createdAtMs)),
      };
    };

    const syncPublicDirectory = async (profile: UserProfile) => {
      const normalizedHandle = profile.validatorUid
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_\-]/g, '')
        .slice(0, 24);
      if (!normalizedHandle) return;
      const safePhoto = sanitizeHttpUrl(profile.photoURL);
      const dirPath = `validatorDirectory/${normalizedHandle}`;
      const dirRef = doc(db, 'validatorDirectory', normalizedHandle);
      try {
        const dirSnap = await getDoc(dirRef);
        if (cancelled) return;
        if (!dirSnap.exists()) {
          await setDoc(dirRef, {
            uid: profile.uid,
            validatorUid: normalizedHandle,
            displayName: (profile.displayName || 'Validator BossX').slice(0, 80),
            photoURL: safePhoto,
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingDir = dirSnap.data();
          if (
            existingDir.uid === profile.uid &&
            (existingDir.displayName !== profile.displayName ||
              existingDir.photoURL !== safePhoto)
          ) {
            await updateDoc(dirRef, {
              displayName: (profile.displayName || 'Validator BossX').slice(
                0,
                80
              ),
              photoURL: safePhoto,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, dirPath);
        } catch {
          // Non-fatal background directory sync failure
        }
      }
    };

    const claimIncomingTransfers = async (records: P2PTransferRecord[]) => {
      for (const item of records) {
        if (
          item.status !== 'sent' ||
          item.recipientUid !== uid ||
          claimingTransferIdsRef.current.has(item.id)
        ) {
          continue;
        }
        claimingTransferIdsRef.current.add(item.id);
        const transferPath = `p2pTransfers/${item.id}`;
        const transferRef = doc(db, 'p2pTransfers', item.id);

        try {
          const claimedAmount = await runTransaction(db, async (tx) => {
            const [transferSnap, currentStateSnap] = await Promise.all([
              tx.get(transferRef),
              tx.get(stateRef),
            ]);
            if (!transferSnap.exists() || !currentStateSnap.exists()) {
              return 0;
            }
            const tData = transferSnap.data();
            if (tData.status !== 'sent' || tData.recipientUid !== uid) {
              return 0;
            }
            const amount =
              typeof tData.amount === 'number' && tData.amount > 0
                ? tData.amount
                : 0;
            if (amount <= 0) return 0;

            const currentBossxBalance = Number(
              currentStateSnap.data().bossxBalance ?? 0
            );
            tx.update(stateRef, {
              bossxBalance: Math.max(0, currentBossxBalance + amount),
              updatedAt: serverTimestamp(),
            });
            tx.update(transferRef, {
              status: 'claimed',
              updatedAt: serverTimestamp(),
            });
            return amount;
          });

          if (claimedAmount > 0 && !cancelled) {
            appendLog(
              'success',
              `P2P Masuk dari @${item.senderValidatorUid} · +${claimedAmount.toFixed(8)} BossX masuk ke My Wallet Balance`
            );
            showToast(
              `Menerima ${claimedAmount.toFixed(8)} BossX dari @${item.senderValidatorUid}.`
            );
          }
        } catch (err) {
          claimingTransferIdsRef.current.delete(item.id);
          try {
            handleFirestoreError(err, OperationType.WRITE, transferPath);
          } catch {
            // Non-fatal; will retry on next transfer snapshot
          }
        }
      }
    };

    const initAndSubscribe = async () => {
      try {
        const userSnap = await getDoc(userRef);
        if (cancelled) return;

        if (!userSnap.exists()) {
          const initialProfile = buildFallbackProfile(
            currentUser,
            authIntentRef.current,
            themeRef.current
          );
          try {
            await setDoc(userRef, {
              ...initialProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, userDocPath);
          }
          setUserProfile(initialProfile);
          void syncPublicDirectory(initialProfile);
        } else {
          const existingUserData = userSnap.data();
          const currentSavedUid =
            typeof existingUserData.validatorUid === 'string'
              ? existingUserData.validatorUid
              : '';
          if (currentSavedUid !== '001x' && isPrimaryOwnerEmail(currentUser.email)) {
            try {
              const primaryDirSnap = await getDoc(
                doc(db, 'validatorDirectory', '001x')
              );
              const isPrimaryAvailable =
                !primaryDirSnap.exists() || primaryDirSnap.data()?.uid === uid;
              if (isPrimaryAvailable) {
                await updateDoc(userRef, {
                  validatorUid: '001x',
                  updatedAt: serverTimestamp(),
                });
              }
            } catch {
              // Ignore non-fatal UID migration check
            }
          }
        }

        const stateSnap = await getDoc(stateRef);
        if (cancelled) return;

        if (!stateSnap.exists()) {
          const initialPayload = serializeMasternodeState(
            uid,
            DEFAULT_NODE_STATE,
            [],
            getDefaultLogs()
          );
          try {
            await setDoc(stateRef, {
              ...initialPayload,
              updatedAt: serverTimestamp(),
            });
            masternodeDocExistsRef.current = true;
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, stateDocPath);
          }
        } else {
          masternodeDocExistsRef.current = true;
          const rawState = stateSnap.data() as Record<string, unknown>;
          if (
            typeof rawState.btcBalance !== 'number' ||
            !Number.isFinite(rawState.btcBalance) ||
            !Array.isArray(rawState.marketHistory)
          ) {
            const upgraded = deserializeMasternodeState(rawState);
            const upgradedPayload = serializeMasternodeState(
              uid,
              upgraded.nodeState,
              upgraded.accessKeys,
              upgraded.logs
            );
            const {ownerId: _ignoredOwner, ...updatableFields} =
              upgradedPayload;
            void _ignoredOwner;
            try {
              await updateDoc(stateRef, {
                ...updatableFields,
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, stateDocPath);
            }
          }
        }

        unsubUser = onSnapshot(
          userRef,
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            const profile: UserProfile = {
              uid: typeof data.uid === 'string' ? data.uid : uid,
              displayName:
                typeof data.displayName === 'string'
                  ? data.displayName
                  : 'Validator BossX',
              username: typeof data.username === 'string' ? data.username : '',
              email: typeof data.email === 'string' ? data.email : '',
              photoURL: sanitizeHttpUrl(data.photoURL),
              authProvider:
                data.authProvider === 'google' ||
                data.authProvider === 'email' ||
                data.authProvider === 'username'
                  ? data.authProvider
                  : 'email',
              validatorUid:
                typeof data.validatorUid === 'string' ? data.validatorUid : '001x',
              theme: data.theme === 'light' ? 'light' : 'dark',
            };
            setUserProfile(profile);
            setTheme(profile.theme);
            void syncPublicDirectory(profile);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, userDocPath);
            } catch {
              // Keep existing profile active on transient snapshot interruption
            }
          }
        );

        unsubState = onSnapshot(
          stateRef,
          (snap) => {
            if (!snap.exists()) {
              setCloudDataLoaded(true);
              return;
            }
            if (snap.metadata.hasPendingWrites) {
              return;
            }
            const parsed = deserializeMasternodeState(
              snap.data() as Record<string, unknown>
            );
            const cloudPayload = serializeMasternodeState(
              uid,
              parsed.nodeState,
              parsed.accessKeys,
              parsed.logs
            );
            lastSyncedSignatureRef.current = buildPersistableSignature(cloudPayload);
            prevCriticalSignatureRef.current = buildCriticalSignature(
              parsed.nodeState,
              parsed.accessKeys
            );
            setNodeState(parsed.nodeState);
            setAccessKeys(parsed.accessKeys);
            setLogs(parsed.logs);
            masternodeDocExistsRef.current = true;
            setCloudDataLoaded(true);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, stateDocPath);
            } catch {
              showToast('Koneksi cloud sempat terputus. Sinkronisasi akan dilanjutkan otomatis.');
            }
          }
        );

        const p2pCollection = collection(db, 'p2pTransfers');
        unsubSentP2P = onSnapshot(
          query(p2pCollection, where('senderUid', '==', uid)),
          (snap) => {
            sentTransfersMap = new Map();
            snap.forEach((docItem) => {
              const rec = parseTransferSnapshot(
                docItem.id,
                docItem.data() as Record<string, unknown>
              );
              sentTransfersMap.set(rec.id, rec);
            });
            syncMergedTransfers();
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'p2pTransfers');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        unsubReceivedP2P = onSnapshot(
          query(p2pCollection, where('recipientUid', '==', uid)),
          (snap) => {
            receivedTransfersMap = new Map();
            const pendingToClaim: P2PTransferRecord[] = [];
            snap.forEach((docItem) => {
              const rec = parseTransferSnapshot(
                docItem.id,
                docItem.data() as Record<string, unknown>
              );
              receivedTransfersMap.set(rec.id, rec);
              if (rec.status === 'sent') {
                pendingToClaim.push(rec);
              }
            });
            syncMergedTransfers();
            if (pendingToClaim.length > 0) {
              void claimIncomingTransfers(pendingToClaim);
            }
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'p2pTransfers');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        const myReferralRef = doc(db, 'referrals', uid);
        unsubMyUpline = onSnapshot(
          myReferralRef,
          (snap) => {
            if (snap.exists()) {
              setMyUpline(
                parseReferralSnapshot(
                  snap.id,
                  snap.data() as Record<string, unknown>
                )
              );
            } else {
              setMyUpline(null);
            }
            setReferralLoaded(true);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, `referrals/${uid}`);
            } catch {
              setReferralLoaded(true);
            }
          }
        );

        const referralsCollection = collection(db, 'referrals');
        unsubInvitedReferrals = onSnapshot(
          query(referralsCollection, where('referrerUid', '==', uid)),
          (snap) => {
            const list: ReferralRecord[] = [];
            snap.forEach((docItem) => {
              list.push(
                parseReferralSnapshot(
                  docItem.id,
                  docItem.data() as Record<string, unknown>
                )
              );
            });
            setInvitedReferrals(list.sort((a, b) => b.createdAtMs - a.createdAtMs));
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'referrals');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        const squarePostsCollection = collection(db, 'squarePosts');
        unsubSquarePosts = onSnapshot(
          query(
            squarePostsCollection,
            where('visibility', '==', 'public'),
            limit(60)
          ),
          (snap) => {
            const items: SquarePostRecord[] = [];
            snap.forEach((docItem) => {
              const data = docItem.data() as Record<string, unknown>;
              const createdAtMs =
                data.createdAt instanceof Timestamp
                  ? data.createdAt.toMillis()
                  : Date.now();
              const sentiment: SquareSentiment =
                data.sentiment === 'bullish' || data.sentiment === 'bearish'
                  ? data.sentiment
                  : 'neutral';
              const rawAsset =
                typeof data.assetTag === 'string' ? data.assetTag : 'GENERAL';
              const assetTag: SquareAssetTag =
                rawAsset === 'BOSSX' ||
                rawAsset === 'BTC' ||
                rawAsset === 'ETH' ||
                rawAsset === 'BNB' ||
                rawAsset === 'SOL' ||
                rawAsset === 'TRX'
                  ? rawAsset
                  : 'GENERAL';
              items.push({
                id: typeof data.id === 'string' ? data.id : docItem.id,
                authorUid: typeof data.authorUid === 'string' ? data.authorUid : '',
                authorValidatorUid:
                  typeof data.authorValidatorUid === 'string'
                    ? data.authorValidatorUid
                    : '001x',
                authorDisplayName:
                  typeof data.authorDisplayName === 'string'
                    ? data.authorDisplayName
                    : 'Validator BossX',
                authorPhotoURL: sanitizeHttpUrl(data.authorPhotoURL),
                content: typeof data.content === 'string' ? data.content : '',
                sentiment,
                assetTag,
                visibility: 'public',
                createdAtMs,
              });
            });
            setSquarePosts(items.sort((a, b) => b.createdAtMs - a.createdAtMs));
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'squarePosts');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );
      } catch (error) {
        if (cancelled) return;
        try {
          handleFirestoreError(error, OperationType.GET, userDocPath);
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    void initAndSubscribe();

    return () => {
      cancelled = true;
      unsubUser?.();
      unsubState?.();
      unsubSentP2P?.();
      unsubReceivedP2P?.();
      unsubMyUpline?.();
      unsubInvitedReferrals?.();
      unsubSquarePosts?.();
    };
  }, [appendLog, authReady, currentUser, setAccessKeys, setLogs, setNodeState, showToast]);

  const persistMasternodeToCloud = useCallback(async () => {
    if (!currentUser || !cloudDataLoaded || isPersistingRef.current) return;
    const uid = currentUser.uid;
    const stateDocPath = `masternodeStates/${uid}`;
    const stateRef = doc(db, 'masternodeStates', uid);
    const payload = serializeMasternodeState(
      uid,
      nodeStateRef.current,
      accessKeysRef.current,
      logsRef.current
    );
    const nextSignature = buildPersistableSignature(payload);
    if (masternodeDocExistsRef.current && nextSignature === lastSyncedSignatureRef.current) {
      return;
    }

    isPersistingRef.current = true;
    try {
      if (masternodeDocExistsRef.current) {
        await updateDoc(stateRef, {
          activeKeyCode: payload.activeKeyCode,
          activeStakeAmount: payload.activeStakeAmount,
          isRunning: payload.isRunning,
          hasStarted: payload.hasStarted,
          contractStartedAt: payload.contractStartedAt,
          remainingSeconds: payload.remainingSeconds,
          sessionReward: payload.sessionReward,
          pendingReward: payload.pendingReward,
          autoClaimSeconds: payload.autoClaimSeconds,
          autoClaimCount: payload.autoClaimCount,
          totalAutoClaimed: payload.totalAutoClaimed,
          usdtBalance: payload.usdtBalance,
          bossxBalance: payload.bossxBalance,
          btcBalance: payload.btcBalance,
          lastTickAt: payload.lastTickAt,
          lastStoppedAtMs: payload.lastStoppedAtMs,
          dailyActivations: payload.dailyActivations,
          claimHistory: payload.claimHistory,
          accessKeys: payload.accessKeys,
          logs: payload.logs,
          depositHistory: payload.depositHistory,
          withdrawalHistory: payload.withdrawalHistory,
          marketHistory: payload.marketHistory,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(stateRef, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        masternodeDocExistsRef.current = true;
      }
      lastSyncedSignatureRef.current = nextSignature;
      lastSavedTimestampRef.current = Date.now();

      const committedStake =
        payload.accessKeys[0]?.stakeAmount &&
        payload.accessKeys[0].stakeAmount >= 10
          ? payload.accessKeys[0].stakeAmount
          : payload.activeStakeAmount >= 10
            ? payload.activeStakeAmount
            : 0;
      const upline = myUplineRef.current;
      if (
        committedStake >= 10 &&
        upline &&
        upline.rewardStatus === 'pending' &&
        upline.refereeStakeAmount === 0
      ) {
        const referralPath = `referrals/${uid}`;
        const rewardBossx = Number((committedStake * 0.05).toFixed(8));
        try {
          await updateDoc(doc(db, 'referrals', uid), {
            refereeStakeAmount: committedStake,
            rewardBossx,
            updatedAt: serverTimestamp(),
          });
          appendLog(
            'info',
            `Bonus referral 5% (${rewardBossx.toFixed(8)} BossX) untuk pengundang @${upline.referrerValidatorUid} telah aktif.`
          );
        } catch (refErr) {
          try {
            handleFirestoreError(refErr, OperationType.UPDATE, referralPath);
          } catch {
            // Non-fatal referral bonus sync error
          }
        }
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, stateDocPath);
      } catch {
        // Keep local session intact and retry on subsequent throttle cycle
      }
    } finally {
      isPersistingRef.current = false;
    }
  }, [
    accessKeysRef,
    appendLog,
    cloudDataLoaded,
    currentUser,
    logsRef,
    nodeStateRef,
  ]);

  useEffect(() => {
    if (!currentUser || !cloudDataLoaded) return;

    const payload = serializeMasternodeState(
      currentUser.uid,
      nodeState,
      accessKeys,
      logs
    );
    const nextSignature = buildPersistableSignature(payload);
    if (nextSignature === lastSyncedSignatureRef.current) {
      return;
    }

    const criticalSig = buildCriticalSignature(nodeState, accessKeys);
    const hasCriticalChange =
      prevCriticalSignatureRef.current !== '' &&
      prevCriticalSignatureRef.current !== criticalSig;
    prevCriticalSignatureRef.current = criticalSig;

    if (hasCriticalChange && saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (saveTimerRef.current !== null) {
      return;
    }

    const elapsedSinceSave = Date.now() - lastSavedTimestampRef.current;
    const delayMs = hasCriticalChange
      ? 250
      : nodeState.isRunning
        ? Math.max(350, 4500 - elapsedSinceSave)
        : 350;

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistMasternodeToCloud();
    }, delayMs);
  }, [
    accessKeys,
    cloudDataLoaded,
    currentUser,
    logs,
    nodeState,
    persistMasternodeToCloud,
  ]);

  useEffect(() => {
    if (!currentUser || !cloudDataLoaded) return;

    const flushToCloud = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      void persistMasternodeToCloud();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushToCloud();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushToCloud);
    window.addEventListener('beforeunload', flushToCloud);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushToCloud);
      window.removeEventListener('beforeunload', flushToCloud);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [cloudDataLoaded, currentUser, persistMasternodeToCloud]);

  const handleSetTheme = useCallback(
    (nextTheme: 'dark' | 'light') => {
      setTheme(nextTheme);
      if (currentUser && userProfile && userProfile.theme !== nextTheme) {
        const userDocPath = `users/${currentUser.uid}`;
        updateDoc(doc(db, 'users', currentUser.uid), {
          theme: nextTheme,
          updatedAt: serverTimestamp(),
        }).catch((error) => {
          try {
            handleFirestoreError(error, OperationType.UPDATE, userDocPath);
          } catch {
            // Keep theme locally even if remote sync fails transiently
          }
        });
      }
    },
    [currentUser, userProfile]
  );

  const handleSignOut = useCallback(async () => {
    try {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      await persistMasternodeToCloud();
      await signOut(auth);
      showToast('Anda telah keluar dari akun.');
    } catch {
      showToast('Gagal keluar akun. Silakan coba lagi.');
    }
  }, [persistMasternodeToCloud, showToast]);

  const handleLookupP2PRecipient = useCallback(
    async (
      rawHandle: string
    ): Promise<{
      ok: boolean;
      message?: string;
      recipient?: ValidatorDirectoryProfile;
    }> => {
      if (!currentUser) {
        return {ok: false, message: 'Sesi login tidak aktif.'};
      }
      const handle = rawHandle.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9_\-]{1,24}$/.test(handle)) {
        return {
          ok: false,
          message:
            'Format @uid tidak valid. Gunakan huruf, angka, garis bawah, atau tanda hubung.',
        };
      }

      const dirPath = `validatorDirectory/${handle}`;
      try {
        const snap = await getDoc(doc(db, 'validatorDirectory', handle));
        if (!snap.exists()) {
          return {
            ok: false,
            message: `Pengguna dengan @${handle} tidak ditemukan. Pastikan akun tujuan sudah pernah login.`,
          };
        }
        const data = snap.data();
        const recipientUid = typeof data.uid === 'string' ? data.uid : '';
        if (!recipientUid) {
          return {ok: false, message: `Data @${handle} tidak lengkap.`};
        }
        if (recipientUid === currentUser.uid) {
          return {
            ok: false,
            message: 'Tidak dapat mengirim transfer P2P ke akun Anda sendiri.',
          };
        }
        return {
          ok: true,
          recipient: {
            uid: recipientUid,
            validatorUid:
              typeof data.validatorUid === 'string' ? data.validatorUid : handle,
            displayName:
              typeof data.displayName === 'string'
                ? data.displayName
                : 'Validator BossX',
            photoURL: sanitizeHttpUrl(data.photoURL),
          },
        };
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, dirPath);
        } catch (wrappedErr) {
          return {
            ok: false,
            message:
              wrappedErr instanceof Error
                ? wrappedErr.message
                : 'Gagal memeriksa @uid tujuan.',
          };
        }
        return {ok: false, message: 'Gagal memeriksa @uid tujuan.'};
      }
    },
    [currentUser]
  );

  const handleSendP2PTransfer = useCallback(
    async (params: {
      recipientHandle: string;
      amount: number;
      note: string;
    }): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Silakan login terlebih dahulu.'};
      }
      const cleanHandle = params.recipientHandle
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      if (!/^[a-z0-9_\-]{1,24}$/.test(cleanHandle)) {
        return {ok: false, message: 'Format @uid penerima tidak valid.'};
      }

      const amount = params.amount;
      if (!Number.isFinite(amount) || amount < 0.01 || amount > 100_000_000) {
        return {
          ok: false,
          message: 'Nominal transfer harus antara 0.01 hingga 100.000.000 BossX.',
        };
      }

      const senderProfile =
        userProfile ??
        buildFallbackProfile(
          currentUser,
          authIntentRef.current,
          themeRef.current
        );
      const senderHandle =
        senderProfile.validatorUid
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_\-]/g, '')
          .slice(0, 24) || '001x';
      const senderDisplayName =
        (senderProfile.displayName || 'Validator BossX').trim().slice(0, 80) ||
        'Validator BossX';
      const cleanNote = params.note.trim().slice(0, 140);

      const dirRef = doc(db, 'validatorDirectory', cleanHandle);
      const stateRef = doc(db, 'masternodeStates', currentUser.uid);
      const transferId = `p2p_${Date.now()}_${getRandomHex(8)}`;
      const transferRef = doc(db, 'p2pTransfers', transferId);

      try {
        const result = await runTransaction(db, async (tx) => {
          const [dirSnap, stateSnap] = await Promise.all([
            tx.get(dirRef),
            tx.get(stateRef),
          ]);

          if (!dirSnap.exists()) {
            throw new Error(
              `PENERIMA_TIDAK_DITEMUKAN:@${cleanHandle} belum terdaftar atau belum pernah login.`
            );
          }

          const dirData = dirSnap.data();
          const recipientUid =
            typeof dirData.uid === 'string' ? dirData.uid : '';
          const recipientDisplayName =
            (typeof dirData.displayName === 'string'
              ? dirData.displayName
              : 'Validator BossX'
            )
              .trim()
              .slice(0, 80) || 'Validator BossX';

          if (!recipientUid || recipientUid === currentUser.uid) {
            throw new Error(
              'PENERIMA_TIDAK_VALID:Tidak dapat mengirim ke akun milik sendiri.'
            );
          }

          if (!stateSnap.exists()) {
            throw new Error(
              'STATE_TIDAK_DITEMUKAN:Data dompet Anda belum siap. Silakan coba lagi.'
            );
          }

          const currentBossxBalance = Number(stateSnap.data().bossxBalance ?? 0);
          if (amount > currentBossxBalance) {
            throw new Error(
              'SALDO_TIDAK_CUKUP:Saldo BossX Anda tidak mencukupi untuk transfer P2P ini.'
            );
          }

          tx.update(stateRef, {
            bossxBalance: Math.max(0, currentBossxBalance - amount),
            updatedAt: serverTimestamp(),
          });

          tx.set(transferRef, {
            id: transferId,
            senderUid: currentUser.uid,
            senderValidatorUid: senderHandle,
            senderDisplayName,
            recipientUid,
            recipientValidatorUid: cleanHandle,
            recipientDisplayName,
            asset: 'BOSSX',
            amount,
            note: cleanNote,
            status: 'sent',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          return {recipientDisplayName};
        });

        appendLog(
          'success',
          `Transfer P2P ${amount.toFixed(8)} BossX ke @${cleanHandle} (${result.recipientDisplayName}) berhasil · tx=${transferId}`
        );
        showToast(
          `Berhasil kirim ${amount.toFixed(8)} BossX ke @${cleanHandle}.`
        );
        return {
          ok: true,
          message: `Transfer ${amount.toFixed(8)} BossX ke @${cleanHandle} (${result.recipientDisplayName}) berhasil dikirim.`,
        };
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        if (
          rawMessage.startsWith('PENERIMA_TIDAK_DITEMUKAN:') ||
          rawMessage.startsWith('PENERIMA_TIDAK_VALID:') ||
          rawMessage.startsWith('STATE_TIDAK_DITEMUKAN:') ||
          rawMessage.startsWith('SALDO_TIDAK_CUKUP:')
        ) {
          const cleanMsg = rawMessage.split(':').slice(1).join(':');
          appendLog(
            'error',
            `Transfer P2P ke @${cleanHandle} ditolak · ${cleanMsg}`
          );
          return {ok: false, message: cleanMsg};
        }

        try {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `p2pTransfers/${transferId}`
          );
        } catch (wrappedErr) {
          return {
            ok: false,
            message:
              wrappedErr instanceof Error
                ? wrappedErr.message
                : 'Transfer P2P gagal diproses.',
          };
        }
        return {ok: false, message: 'Transfer P2P gagal diproses.'};
      }
    },
    [appendLog, currentUser, showToast, userProfile]
  );

  const handleBindReferrer = useCallback(
    async (rawCode: string): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Silakan login terlebih dahulu.'};
      }

      const cleanCode = rawCode.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9_\-]{1,24}$/.test(cleanCode)) {
        return {
          ok: false,
          message:
            'Format kode referral @uid tidak valid. Gunakan huruf, angka, garis bawah, atau tanda hubung.',
        };
      }

      const myProfile =
        userProfile ??
        buildFallbackProfile(
          currentUser,
          authIntentRef.current,
          themeRef.current
        );
      const myValidatorHandle =
        myProfile.validatorUid
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_\-]/g, '')
          .slice(0, 24) || '001x';
      const myDisplayName =
        (myProfile.displayName || 'Validator BossX').trim().slice(0, 80) ||
        'Validator BossX';

      if (cleanCode === myValidatorHandle) {
        return {
          ok: false,
          message: 'Tidak dapat menggunakan kode referral milik sendiri.',
        };
      }

      const dirRef = doc(db, 'validatorDirectory', cleanCode);
      const myReferralRef = doc(db, 'referrals', currentUser.uid);
      const myStateRef = doc(db, 'masternodeStates', currentUser.uid);

      try {
        const result = await runTransaction(db, async (tx) => {
          const [existingRefSnap, dirSnap, myStateSnap] = await Promise.all([
            tx.get(myReferralRef),
            tx.get(dirRef),
            tx.get(myStateRef),
          ]);

          if (existingRefSnap.exists()) {
            throw new Error(
              'SUDAH_TERKAIT:Akun Anda sudah memiliki pengundang referral yang terdaftar.'
            );
          }

          if (!dirSnap.exists()) {
            throw new Error(
              `KODE_TIDAK_DITEMUKAN:Kode referral @${cleanCode} tidak ditemukan. Pastikan pengundang sudah pernah login.`
            );
          }

          const dirData = dirSnap.data();
          const referrerUid =
            typeof dirData.uid === 'string' ? dirData.uid : '';
          const referrerDisplayName =
            (typeof dirData.displayName === 'string'
              ? dirData.displayName
              : 'Validator BossX'
            )
              .trim()
              .slice(0, 80) || 'Validator BossX';

          if (!referrerUid || referrerUid === currentUser.uid) {
            throw new Error(
              'REFERRER_TIDAK_VALID:Tidak dapat menautkan akun milik sendiri sebagai pengundang.'
            );
          }

          const stateData = myStateSnap.exists() ? myStateSnap.data() : {};
          const stateKeys = Array.isArray(stateData.accessKeys)
            ? (stateData.accessKeys as Array<{stakeAmount?: unknown}>)
            : [];
          const firstKeyStake =
            stateKeys.length > 0 && typeof stateKeys[0]?.stakeAmount === 'number'
              ? Number(stateKeys[0].stakeAmount)
              : 0;
          const activeStake =
            typeof stateData.activeStakeAmount === 'number'
              ? Number(stateData.activeStakeAmount)
              : 0;
          const verifiedStake =
            firstKeyStake >= 10
              ? firstKeyStake
              : activeStake >= 10
                ? activeStake
                : 0;
          const rewardBossx =
            verifiedStake >= 10
              ? Number((verifiedStake * 0.05).toFixed(8))
              : 0;

          tx.set(myReferralRef, {
            refereeUid: currentUser.uid,
            refereeValidatorUid: myValidatorHandle,
            refereeDisplayName: myDisplayName,
            referrerUid,
            referrerValidatorUid: cleanCode,
            referrerDisplayName,
            refereeStakeAmount: verifiedStake,
            rewardBossx,
            rewardStatus: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          return {referrerDisplayName};
        });

        safeRemoveStorageItem(STORAGE_KEYS.pendingRefCode);

        appendLog(
          'success',
          `Kode referral @${cleanCode} (${result.referrerDisplayName}) berhasil dikaitkan ke akun Anda.`
        );
        showToast(
          `Berhasil terhubung dengan pengundang @${cleanCode} (${result.referrerDisplayName}).`
        );
        return {
          ok: true,
          message: `Kode referral @${cleanCode} (${result.referrerDisplayName}) berhasil ditautkan secara permanen.`,
        };
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        if (
          rawMessage.startsWith('SUDAH_TERKAIT:') ||
          rawMessage.startsWith('KODE_TIDAK_DITEMUKAN:') ||
          rawMessage.startsWith('REFERRER_TIDAK_VALID:')
        ) {
          const cleanMsg = rawMessage.split(':').slice(1).join(':');
          return {ok: false, message: cleanMsg};
        }

        try {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `referrals/${currentUser.uid}`
          );
        } catch (wrappedErr) {
          return {
            ok: false,
            message:
              wrappedErr instanceof Error
                ? wrappedErr.message
                : 'Gagal menautkan kode referral.',
          };
        }
        return {ok: false, message: 'Gagal menautkan kode referral.'};
      }
    },
    [appendLog, currentUser, showToast, userProfile]
  );

  useEffect(() => {
    if (
      !currentUser ||
      !cloudDataLoaded ||
      !referralLoaded ||
      !userProfile ||
      myUpline !== null ||
      autoBoundRefAttemptedRef.current
    ) {
      return;
    }

    const pendingCode = safeGetStorageItem(STORAGE_KEYS.pendingRefCode);
    if (!pendingCode) return;

    autoBoundRefAttemptedRef.current = true;
    const cleanPending = pendingCode.trim().replace(/^@+/, '').toLowerCase();
    const myHandle = userProfile.validatorUid.trim().toLowerCase();
    if (!cleanPending || cleanPending === myHandle) {
      safeRemoveStorageItem(STORAGE_KEYS.pendingRefCode);
      return;
    }

    void handleBindReferrer(cleanPending).then((res) => {
      if (!res.ok) {
        safeRemoveStorageItem(STORAGE_KEYS.pendingRefCode);
      }
    });
  }, [
    cloudDataLoaded,
    currentUser,
    handleBindReferrer,
    myUpline,
    referralLoaded,
    userProfile,
  ]);

  const handleClaimReferralBonus = useCallback(
    async (refereeUids?: string[]): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Silakan login terlebih dahulu.'};
      }

      const targets = invitedReferrals.filter(
        (item) =>
          item.rewardStatus === 'pending' &&
          item.rewardBossx > 0 &&
          item.referrerUid === currentUser.uid &&
          (!refereeUids || refereeUids.includes(item.refereeUid))
      );

      if (targets.length === 0) {
        return {
          ok: false,
          message: 'Belum ada bonus referral 5% yang siap diklaim.',
        };
      }

      const stateRef = doc(db, 'masternodeStates', currentUser.uid);
      let totalClaimed = 0;
      let claimedCount = 0;

      for (const item of targets) {
        const referralRef = doc(db, 'referrals', item.refereeUid);
        const referralPath = `referrals/${item.refereeUid}`;

        try {
          const claimedAmount = await runTransaction(db, async (tx) => {
            const [refSnap, stateSnap] = await Promise.all([
              tx.get(referralRef),
              tx.get(stateRef),
            ]);

            if (!refSnap.exists() || !stateSnap.exists()) {
              return 0;
            }

            const refData = refSnap.data();
            if (
              refData.referrerUid !== currentUser.uid ||
              refData.rewardStatus !== 'pending'
            ) {
              return 0;
            }

            const rewardAmount = Number(refData.rewardBossx ?? 0);
            if (!Number.isFinite(rewardAmount) || rewardAmount <= 0) {
              return 0;
            }

            const currentBossx = Number(stateSnap.data().bossxBalance ?? 0);
            tx.update(stateRef, {
              bossxBalance: Math.max(0, currentBossx + rewardAmount),
              updatedAt: serverTimestamp(),
            });
            tx.update(referralRef, {
              rewardStatus: 'claimed',
              updatedAt: serverTimestamp(),
            });

            return rewardAmount;
          });

          if (claimedAmount > 0) {
            totalClaimed += claimedAmount;
            claimedCount += 1;
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, referralPath);
          } catch (wrappedErr) {
            return {
              ok: false,
              message:
                wrappedErr instanceof Error
                  ? wrappedErr.message
                  : 'Gagal mengklaim bonus referral.',
            };
          }
        }
      }

      if (claimedCount === 0) {
        return {
          ok: false,
          message: 'Bonus referral sudah diklaim sebelumnya atau belum tersedia.',
        };
      }

      appendLog(
        'success',
        `Klaim bonus referral berhasil · +${totalClaimed.toFixed(8)} BossX (${claimedCount} undangan) masuk ke My Wallet Balance`
      );
      showToast(
        `Berhasil klaim +${totalClaimed.toFixed(8)} BossX bonus referral!`
      );

      return {
        ok: true,
        message: `Berhasil mengklaim ${totalClaimed.toFixed(8)} BossX dari ${claimedCount} validator undangan ke My Wallet Balance.`,
      };
    },
    [appendLog, currentUser, invitedReferrals, showToast]
  );

  const handlePublishSquarePost = useCallback(
    async ({
      content,
      sentiment,
      assetTag,
    }: {
      content: string;
      sentiment: SquareSentiment;
      assetTag: SquareAssetTag;
    }): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Sesi login tidak ditemukan.'};
      }
      const trimmedContent = content.trim().slice(0, 500);
      if (!trimmedContent) {
        return {ok: false, message: 'Isi postingan tidak boleh kosong.'};
      }

      const activeProfile =
        userProfile ?? buildFallbackProfile(currentUser, authIntentRef.current, theme);
      const authorValidatorUid =
        activeProfile.validatorUid
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_\-]/g, '')
          .slice(0, 24) || 'bx01';
      const authorDisplayName =
        (activeProfile.displayName || 'Validator BossX').trim().slice(0, 80) ||
        'Validator BossX';
      const authorPhotoURL = sanitizeHttpUrl(activeProfile.photoURL);
      const postId = `sq_${Date.now()}_${getRandomHex(8)}`;
      const postPath = `squarePosts/${postId}`;

      try {
        await setDoc(doc(db, 'squarePosts', postId), {
          id: postId,
          authorUid: currentUser.uid,
          authorValidatorUid,
          authorDisplayName,
          authorPhotoURL,
          content: trimmedContent,
          sentiment,
          assetTag,
          visibility: 'public',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Postingan dipublikasikan ke BossX News.');
        return {
          ok: true,
          message: 'Postingan berhasil dipublikasikan ke BossX News.',
        };
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, postPath);
        } catch {
          return {
            ok: false,
            message: 'Gagal mempublikasikan postingan ke BossX News.',
          };
        }
        return {ok: false, message: 'Gagal mempublikasikan postingan.'};
      }
    },
    [currentUser, showToast, theme, userProfile]
  );

  const handleDeleteSquarePost = useCallback(
    async (postId: string): Promise<{ok: boolean; message: string}> => {
      if (!currentUser || !postId) {
        return {ok: false, message: 'Tidak diizinkan menghapus postingan.'};
      }
      const postPath = `squarePosts/${postId}`;
      try {
        await deleteDoc(doc(db, 'squarePosts', postId));
        showToast('Postingan dihapus dari BossX News.');
        return {ok: true, message: 'Postingan berhasil dihapus.'};
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, postPath);
        } catch {
          return {ok: false, message: 'Gagal menghapus postingan.'};
        }
        return {ok: false, message: 'Gagal menghapus postingan.'};
      }
    },
    [currentUser, showToast]
  );

  return {
    authReady,
    currentUser,
    userProfile,
    cloudDataLoaded,
    fatalError,
    theme,
    handleSetTheme,
    authIntentRef,
    p2pTransfers,
    myUpline,
    invitedReferrals,
    squarePosts,
    handleSignOut,
    handleLookupP2PRecipient,
    handleSendP2PTransfer,
    handleBindReferrer,
    handleClaimReferralBonus,
    handlePublishSquarePost,
    handleDeleteSquarePost,
  };
}
