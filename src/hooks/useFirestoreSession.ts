import {onAuthStateChanged, signOut, type User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import {OperationType, auth, db, handleFirestoreError} from '../firebase';
import type {AuthProviderKind, UserProfile} from '../types/auth';
import type {
  AccessKeyItem,
  ChatChannelId,
  ChatMessageRecord,
  ChatPinRecord,
  EngineLogEntry,
  LogLevel,
  P2PTransferRecord,
  ReferralBonusRecord,
  ReferralRecord,
  RegisteredValidatorRecord,
  SquareAssetTag,
  SquarePostRecord,
  SquareSentiment,
  ValidatorDirectoryProfile,
} from '../types/masternode';
import {
  DEFAULT_NODE_STATE,
  MAX_ACCESS_KEYS,
  STORAGE_KEYS,
  buildCriticalStateFingerprint,
  buildFallbackProfile,
  deserializeMasternodeState,
  formatLogTimestamp,
  getDefaultLogs,
  getInitialTheme,
  getRandomHex,
  normalizeEmailCanonical,
  safeGetStorageItem,
  safeRemoveStorageItem,
  safeSetStorageItem,
  sanitizeHttpUrl,
  serializeMasternodeState,
  type AuthIntentInfo,
  type NodeState,
} from '../utils/masternodeEngine';

const CLOUD_CHECKPOINT_INTERVAL_MS = 60_000;
const QUOTA_COOLDOWN_MS = 5 * 60_000;

function isFirestoreQuotaError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: unknown}).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    code === 'resource-exhausted' ||
    /resource-exhausted|Quota limit exceeded|Quota exceeded/i.test(msg)
  );
}

function isPrimaryOwnerEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return (
    normalized === 'bossx.yee@gmail.com' ||
    normalized === 'muliawan.yee@gmail.com' ||
    normalized === 'mercuryyee@gmail.com'
  );
}

function isRegistrationViewerEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return (
    isPrimaryOwnerEmail(normalized) || normalized === 'ry.official87@gmail.com'
  );
}

async function fetchDocFast(docRef: DocumentReference, timeoutMs = 4500) {
  const serverPromise = getDoc(docRef);
  void serverPromise.catch(() => undefined);
  const timeoutPromise = new Promise<null>((resolve) => {
    window.setTimeout(() => resolve(null), timeoutMs);
  });
  const first = await Promise.race([serverPromise, timeoutPromise]);
  if (first !== null) {
    return first;
  }
  try {
    const cached = await getDocFromCache(docRef);
    if (cached.exists()) {
      return cached;
    }
  } catch {
    // Cache miss; continue awaiting serverPromise
  }
  return await serverPromise;
}

export interface PendingRegistrationState {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  authProvider: AuthProviderKind;
  reason: 'register_required' | 'invalid_referral';
  initialReferralCode: string;
  initialError: string | null;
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
  const [pendingRegistration, setPendingRegistration] =
    useState<PendingRegistrationState | null>(null);
  const [registrationVersion, setRegistrationVersion] = useState(0);
  const [cloudDataLoaded, setCloudDataLoaded] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [p2pTransfers, setP2pTransfers] = useState<P2PTransferRecord[]>([]);
  const [myUpline, setMyUpline] = useState<ReferralRecord | null>(null);
  const [invitedReferrals, setInvitedReferrals] = useState<ReferralRecord[]>([]);
  const [referralBonuses, setReferralBonuses] = useState<ReferralBonusRecord[]>([]);
  const [myKeyBonuses, setMyKeyBonuses] = useState<ReferralBonusRecord[]>([]);
  const [referralLoaded, setReferralLoaded] = useState(false);
  const [squarePosts, setSquarePosts] = useState<SquarePostRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [chatPins, setChatPins] = useState<Partial<Record<ChatChannelId, ChatPinRecord>>>({});
  const [registryUsers, setRegistryUsers] = useState<
    Array<{
      uid: string;
      validatorUid: string;
      displayName: string;
      username: string;
      email: string;
      authProvider: 'google' | 'email' | 'username';
      createdAtMs: number;
    }>
  >([]);
  const [registryReferrals, setRegistryReferrals] = useState<ReferralRecord[]>([]);
  const [registryReferralBonuses, setRegistryReferralBonuses] = useState<
    ReferralBonusRecord[]
  >([]);

  const authIntentRef = useRef<AuthIntentInfo | null>(null);
  const lastChatSentAtRef = useRef<number>(0);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const masternodeDocExistsRef = useRef(false);
  const lastSavedTimestampRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const lastPersistedFingerprintRef = useRef<string>('');
  const isApplyingSnapshotRef = useRef(false);
  const quotaCooldownUntilRef = useRef(0);
  const quotaToastShownRef = useRef(false);
  const isPersistingRef = useRef(false);
  const claimingTransferIdsRef = useRef<Set<string>>(new Set());
  const autoBoundRefAttemptedRef = useRef(false);
  const myUplineRef = useRef<ReferralRecord | null>(null);
  myUplineRef.current = myUpline;
  const myKeyBonusesRef = useRef<ReferralBonusRecord[]>([]);
  myKeyBonusesRef.current = myKeyBonuses;
  const syncedKeyBonusIdsRef = useRef<Set<string>>(new Set());
  const userProfileRef = useRef<UserProfile | null>(null);
  userProfileRef.current = userProfile;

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
        lastPersistedFingerprintRef.current = '';
        isApplyingSnapshotRef.current = false;
        quotaCooldownUntilRef.current = 0;
        quotaToastShownRef.current = false;
        setUserProfile(null);
        setPendingRegistration(null);
        setCloudDataLoaded(false);
        masternodeDocExistsRef.current = false;
        claimingTransferIdsRef.current.clear();
        autoBoundRefAttemptedRef.current = false;
        syncedKeyBonusIdsRef.current.clear();
        safeRemoveStorageItem(STORAGE_KEYS.pendingRegisterIntent);
        setNodeState(DEFAULT_NODE_STATE);
        setAccessKeys([]);
        setLogs(getDefaultLogs());
        setP2pTransfers([]);
        setMyUpline(null);
        setInvitedReferrals([]);
        setReferralBonuses([]);
        setMyKeyBonuses([]);
        setReferralLoaded(false);
        setSquarePosts([]);
        setChatMessages([]);
        setChatPins({});
        setRegistryUsers([]);
        setRegistryReferrals([]);
        setRegistryReferralBonuses([]);
        lastChatSentAtRef.current = 0;
      }
    });
    return () => unsubscribe();
  }, [setAccessKeys, setLogs, setNodeState]);

  const activateNewValidatorAccount = useCallback(
    async (
      firebaseUser: User,
      referralCodeInput: string,
      overrideDisplayName?: string
    ): Promise<{ok: boolean; message: string; profile?: UserProfile}> => {
      const cleanCode = referralCodeInput
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      if (!/^[a-z0-9_\-]{1,24}$/.test(cleanCode)) {
        return {
          ok: false,
          message:
            'Format kode referral @uid tidak valid. Gunakan huruf, angka, garis bawah (_), atau tanda hubung (-).',
        };
      }

      const uid = firebaseUser.uid;
      const userDocPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);
      const counterRef = doc(db, 'systemCounters', 'validatorUid');
      const referrerDirRef = doc(db, 'validatorDirectory', cleanCode);

      const baseProfile = buildFallbackProfile(
        firebaseUser,
        authIntentRef.current,
        themeRef.current
      );
      const finalDisplayName =
        (overrideDisplayName?.trim() || baseProfile.displayName || 'Validator BossX')
          .slice(0, 80) || 'Validator BossX';

      try {
        const result = await runTransaction(db, async (tx) => {
          const [freshUserSnap, counterSnap, referrerDirSnap] =
            await Promise.all([
              tx.get(userRef),
              tx.get(counterRef),
              tx.get(referrerDirRef),
            ]);

          if (freshUserSnap.exists()) {
            return {
              alreadyExists: true,
              profile: null as UserProfile | null,
              referrerDisplayName: '',
            };
          }

          if (!referrerDirSnap.exists()) {
            throw new Error(
              `REFERRAL_INVALID:Kode referral @${cleanCode} tidak ditemukan atau belum aktif. Gunakan @uid validator yang sudah terdaftar.`
            );
          }

          const refDirData = referrerDirSnap.data();
          const referrerUid =
            typeof refDirData.uid === 'string' ? refDirData.uid : '';
          const referrerDisplayName =
            (typeof refDirData.displayName === 'string'
              ? refDirData.displayName
              : 'Validator BossX'
            )
              .trim()
              .slice(0, 80) || 'Validator BossX';

          if (!referrerUid || referrerUid === uid) {
            throw new Error(
              'REFERRAL_SELF:Tidak dapat menggunakan kode referral milik akun sendiri.'
            );
          }

          let candidateNum = 101;
          if (counterSnap.exists()) {
            const rawNext = Number(counterSnap.data()?.nextNumber ?? 101);
            if (Number.isFinite(rawNext) && rawNext >= 101) {
              candidateNum = Math.floor(rawNext);
            }
          }

          let chosenHandle = '';
          let chosenNum = candidateNum;
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const tryNum = candidateNum + attempt;
            const handle = `${tryNum}x`;
            const dirSnap = await tx.get(
              doc(db, 'validatorDirectory', handle)
            );
            if (!dirSnap.exists()) {
              chosenHandle = handle;
              chosenNum = tryNum;
              break;
            }
          }

          if (!chosenHandle) {
            throw new Error(
              'UID_SLOT_FULL:Slot UID berurutan sementara penuh. Silakan coba beberapa saat lagi.'
            );
          }

          const nextNumber = Math.max(102, chosenNum + 1);
          const createdProfile: UserProfile = {
            ...baseProfile,
            displayName: finalDisplayName,
            validatorUid: chosenHandle,
          };

          if (counterSnap.exists()) {
            tx.update(counterRef, {
              nextNumber,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(counterRef, {
              nextNumber,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(userRef, {
            ...createdProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'validatorDirectory', chosenHandle), {
            uid,
            validatorUid: chosenHandle,
            displayName: finalDisplayName,
            photoURL: sanitizeHttpUrl(createdProfile.photoURL),
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'referrals', uid), {
            refereeUid: uid,
            refereeValidatorUid: chosenHandle,
            refereeDisplayName: finalDisplayName,
            referrerUid,
            referrerValidatorUid: cleanCode,
            referrerDisplayName,
            refereeStakeAmount: 0,
            rewardBossx: 0,
            rewardStatus: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          return {
            alreadyExists: false,
            profile: createdProfile,
            referrerDisplayName,
          };
        });

        safeRemoveStorageItem(STORAGE_KEYS.pendingRefCode);
        safeRemoveStorageItem(STORAGE_KEYS.pendingRegisterIntent);

        if (result.profile) {
          showToast(
            `Akun aktif dengan UID ${result.profile.validatorUid} (undangan @${cleanCode}).`
          );
          return {
            ok: true,
            message: `Pendaftaran berhasil. UID Validator Anda: ${result.profile.validatorUid}.`,
            profile: result.profile,
          };
        }

        return {
          ok: true,
          message: 'Akun sudah terdaftar dan aktif.',
        };
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        if (
          rawMessage.startsWith('REFERRAL_INVALID:') ||
          rawMessage.startsWith('REFERRAL_SELF:') ||
          rawMessage.startsWith('UID_SLOT_FULL:')
        ) {
          return {
            ok: false,
            message: rawMessage.split(':').slice(1).join(':'),
          };
        }

        try {
          handleFirestoreError(err, OperationType.CREATE, userDocPath);
        } catch (wrappedErr) {
          return {
            ok: false,
            message:
              wrappedErr instanceof Error
                ? wrappedErr.message
                : 'Gagal memverifikasi kode referral dan mengaktifkan akun.',
          };
        }
        return {
          ok: false,
          message: 'Gagal memverifikasi kode referral dan mengaktifkan akun.',
        };
      }
    },
    [showToast]
  );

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
    let unsubReferralBonuses: (() => void) | null = null;
    let unsubMyKeyBonuses: (() => void) | null = null;
    let unsubSquarePosts: (() => void) | null = null;
    let unsubChatMessages: (() => void) | null = null;
    let unsubChatPins: (() => void) | null = null;
    let unsubRegistryUsers: (() => void) | null = null;
    let unsubRegistryReferrals: (() => void) | null = null;
    let unsubRegistryReferralBonuses: (() => void) | null = null;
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

    const parseReferralBonusSnapshot = (
      docId: string,
      data: Record<string, unknown>
    ): ReferralBonusRecord => {
      const createdAtMs =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : Date.now();
      return {
        id: typeof data.id === 'string' ? data.id : docId,
        refereeUid: typeof data.refereeUid === 'string' ? data.refereeUid : '',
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
        slotIndex: typeof data.slotIndex === 'number' ? data.slotIndex : 1,
        keyId: typeof data.keyId === 'string' ? data.keyId : '',
        keyCode: typeof data.keyCode === 'string' ? data.keyCode : '',
        stakeAmount:
          typeof data.stakeAmount === 'number' ? data.stakeAmount : 0,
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
        const [userSnap, initialStateSnap] = await Promise.all([
          fetchDocFast(userRef),
          fetchDocFast(stateRef),
        ]);
        if (cancelled) return;

        let stateSnap = initialStateSnap;

        if (!userSnap.exists()) {
          const baseProfile = buildFallbackProfile(
            currentUser,
            authIntentRef.current,
            themeRef.current
          );

          if (isPrimaryOwnerEmail(currentUser.email)) {
            const primaryProfile: UserProfile = {
              ...baseProfile,
              validatorUid: '001x',
            };
            try {
              await setDoc(userRef, {
                ...primaryProfile,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, userDocPath);
            }
            setPendingRegistration(null);
            setUserProfile(primaryProfile);
            void syncPublicDirectory(primaryProfile);
          } else {
            const storedRegisterIntent =
              safeGetStorageItem(STORAGE_KEYS.pendingRegisterIntent) === '1';
            const storedRefCode =
              safeGetStorageItem(STORAGE_KEYS.pendingRefCode) ?? '';
            const intendedMode =
              authIntentRef.current?.authMode ??
              (storedRegisterIntent ? 'register' : 'login');
            const intendedRefCode = (
              authIntentRef.current?.referralCode ?? storedRefCode
            )
              .trim()
              .replace(/^@+/, '')
              .toLowerCase();

            safeRemoveStorageItem(STORAGE_KEYS.pendingRegisterIntent);

            if (
              intendedMode === 'register' &&
              /^[a-z0-9_\-]{1,24}$/.test(intendedRefCode)
            ) {
              const activation = await activateNewValidatorAccount(
                currentUser,
                intendedRefCode,
                baseProfile.displayName
              );
              if (cancelled) return;
              if (!activation.ok) {
                setPendingRegistration({
                  uid: currentUser.uid,
                  email: baseProfile.email || currentUser.email || '',
                  displayName: baseProfile.displayName,
                  photoURL: baseProfile.photoURL,
                  authProvider: baseProfile.authProvider,
                  reason: 'invalid_referral',
                  initialReferralCode: intendedRefCode,
                  initialError: activation.message,
                });
                setCloudDataLoaded(true);
                return;
              }
              setPendingRegistration(null);
              if (activation.profile) {
                setUserProfile(activation.profile);
              }
            } else {
              setPendingRegistration({
                uid: currentUser.uid,
                email: baseProfile.email || currentUser.email || '',
                displayName: baseProfile.displayName,
                photoURL: baseProfile.photoURL,
                authProvider: baseProfile.authProvider,
                reason: 'register_required',
                initialReferralCode: /^[a-z0-9_\-]{1,24}$/.test(intendedRefCode)
                  ? intendedRefCode
                  : '',
                initialError: null,
              });
              setCloudDataLoaded(true);
              return;
            }
          }
        } else {
          setPendingRegistration(null);
          const existingUserData = userSnap.data();
          const currentSavedUid =
            typeof existingUserData.validatorUid === 'string'
              ? existingUserData.validatorUid
              : '';
          const loadedProfile: UserProfile = {
            uid:
              typeof existingUserData.uid === 'string'
                ? existingUserData.uid
                : uid,
            displayName:
              typeof existingUserData.displayName === 'string'
                ? existingUserData.displayName
                : 'Validator BossX',
            username:
              typeof existingUserData.username === 'string'
                ? existingUserData.username
                : '',
            email:
              typeof existingUserData.email === 'string'
                ? existingUserData.email
                : '',
            photoURL: sanitizeHttpUrl(existingUserData.photoURL),
            authProvider:
              existingUserData.authProvider === 'google' ||
              existingUserData.authProvider === 'email' ||
              existingUserData.authProvider === 'username'
                ? existingUserData.authProvider
                : 'email',
            validatorUid: currentSavedUid || '001x',
            theme: existingUserData.theme === 'light' ? 'light' : 'dark',
          };
          setUserProfile(loadedProfile);
          setTheme(loadedProfile.theme);

          if (currentSavedUid !== '001x' && isPrimaryOwnerEmail(currentUser.email)) {
            void (async () => {
              try {
                const primaryDirSnap = await getDoc(
                  doc(db, 'validatorDirectory', '001x')
                );
                if (cancelled) return;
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
            })();
          }
        }

        if (!stateSnap.exists()) {
          stateSnap = await getDoc(stateRef);
          if (cancelled) return;
        }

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
          setCloudDataLoaded(true);
        } else {
          masternodeDocExistsRef.current = true;
          const rawState = stateSnap.data() as Record<string, unknown>;
          const parsed = deserializeMasternodeState(rawState);

          isApplyingSnapshotRef.current = true;
          lastPersistedFingerprintRef.current = buildCriticalStateFingerprint(
            parsed.nodeState,
            parsed.accessKeys,
            parsed.logs
          );
          lastSavedTimestampRef.current = Date.now();
          setNodeState(parsed.nodeState);
          setAccessKeys(parsed.accessKeys);
          setLogs(parsed.logs);
          setCloudDataLoaded(true);
          window.setTimeout(() => {
            isApplyingSnapshotRef.current = false;
          }, 80);

          const needsBtcReset = rawState.btcResetApplied !== true;
          const needsStructuralUpgrade =
            typeof rawState.btcBalance !== 'number' ||
            !Number.isFinite(rawState.btcBalance) ||
            !Array.isArray(rawState.marketHistory);

          if (needsBtcReset || needsStructuralUpgrade) {
            void (async () => {
              try {
                if (needsBtcReset && !needsStructuralUpgrade) {
                  await updateDoc(stateRef, {
                    btcBalance: 0,
                    btcResetApplied: true,
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  const upgradedPayload = serializeMasternodeState(
                    uid,
                    needsBtcReset
                      ? {...parsed.nodeState, btcBalance: 0}
                      : parsed.nodeState,
                    parsed.accessKeys,
                    parsed.logs
                  );
                  const {ownerId: _ignoredOwner, ...updatableFields} =
                    upgradedPayload;
                  void _ignoredOwner;
                  await updateDoc(stateRef, {
                    ...updatableFields,
                    updatedAt: serverTimestamp(),
                  });
                }
              } catch (err) {
                if (isFirestoreQuotaError(err)) {
                  quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
                  return;
                }
                try {
                  handleFirestoreError(err, OperationType.UPDATE, stateDocPath);
                } catch {
                  // Non-fatal background upgrade failure; will retry on next sync
                }
              }
            })();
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
            isApplyingSnapshotRef.current = true;
            const parsed = deserializeMasternodeState(
              snap.data() as Record<string, unknown>
            );
            lastPersistedFingerprintRef.current = buildCriticalStateFingerprint(
              parsed.nodeState,
              parsed.accessKeys,
              parsed.logs
            );
            lastSavedTimestampRef.current = Date.now();
            setNodeState(parsed.nodeState);
            setAccessKeys(parsed.accessKeys);
            setLogs(parsed.logs);
            masternodeDocExistsRef.current = true;
            setCloudDataLoaded(true);
            window.setTimeout(() => {
              isApplyingSnapshotRef.current = false;
            }, 80);
          },
          (error) => {
            if (isFirestoreQuotaError(error)) {
              quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
              setCloudDataLoaded(true);
              return;
            }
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

        const bonusesCollection = collection(db, 'referralBonuses');
        unsubReferralBonuses = onSnapshot(
          query(bonusesCollection, where('referrerUid', '==', uid)),
          (snap) => {
            const list: ReferralBonusRecord[] = [];
            snap.forEach((docItem) => {
              list.push(
                parseReferralBonusSnapshot(
                  docItem.id,
                  docItem.data() as Record<string, unknown>
                )
              );
            });
            setReferralBonuses(list.sort((a, b) => b.createdAtMs - a.createdAtMs));
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'referralBonuses');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        unsubMyKeyBonuses = onSnapshot(
          query(bonusesCollection, where('refereeUid', '==', uid)),
          (snap) => {
            const list: ReferralBonusRecord[] = [];
            snap.forEach((docItem) => {
              const parsed = parseReferralBonusSnapshot(
                docItem.id,
                docItem.data() as Record<string, unknown>
              );
              syncedKeyBonusIdsRef.current.add(parsed.id);
              list.push(parsed);
            });
            setMyKeyBonuses(list.sort((a, b) => a.slotIndex - b.slotIndex));
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'referralBonuses');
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

        const chatMessagesCollection = collection(db, 'chatMessages');
        unsubChatMessages = onSnapshot(
          query(
            chatMessagesCollection,
            where('visibility', '==', 'public'),
            limit(200)
          ),
          (snap) => {
            const items: ChatMessageRecord[] = [];
            snap.forEach((docItem) => {
              const data = docItem.data() as Record<string, unknown>;
              const rawChannel =
                typeof data.channelId === 'string' ? data.channelId : 'umum';
              const channelId: ChatChannelId =
                rawChannel === 'market' ||
                rawChannel === 'node' ||
                rawChannel === 'p2p'
                  ? rawChannel
                  : 'umum';
              const createdAtMs =
                data.createdAt instanceof Timestamp
                  ? data.createdAt.toMillis()
                  : Date.now();
              items.push({
                id: typeof data.id === 'string' ? data.id : docItem.id,
                channelId,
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
                authorIsOwner: Boolean(data.authorIsOwner),
                content: typeof data.content === 'string' ? data.content : '',
                replyToId:
                  typeof data.replyToId === 'string' ? data.replyToId : '',
                replyToAuthorUid:
                  typeof data.replyToAuthorUid === 'string'
                    ? data.replyToAuthorUid
                    : '',
                replyToSnippet:
                  typeof data.replyToSnippet === 'string'
                    ? data.replyToSnippet
                    : '',
                visibility: 'public',
                createdAtMs,
              });
            });
            setChatMessages(items.sort((a, b) => a.createdAtMs - b.createdAtMs));
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'chatMessages');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        const chatPinsCollection = collection(db, 'chatPins');
        unsubChatPins = onSnapshot(
          query(
            chatPinsCollection,
            where('visibility', '==', 'public'),
            limit(10)
          ),
          (snap) => {
            const nextPins: Partial<Record<ChatChannelId, ChatPinRecord>> = {};
            snap.forEach((docItem) => {
              const data = docItem.data() as Record<string, unknown>;
              const rawChannel =
                typeof data.channelId === 'string' ? data.channelId : docItem.id;
              if (
                rawChannel !== 'umum' &&
                rawChannel !== 'market' &&
                rawChannel !== 'node' &&
                rawChannel !== 'p2p'
              ) {
                return;
              }
              const updatedAtMs =
                data.updatedAt instanceof Timestamp
                  ? data.updatedAt.toMillis()
                  : Date.now();
              nextPins[rawChannel] = {
                channelId: rawChannel,
                messageId:
                  typeof data.messageId === 'string' ? data.messageId : '',
                authorValidatorUid:
                  typeof data.authorValidatorUid === 'string'
                    ? data.authorValidatorUid
                    : '001x',
                authorDisplayName:
                  typeof data.authorDisplayName === 'string'
                    ? data.authorDisplayName
                    : 'Master Owner',
                content: typeof data.content === 'string' ? data.content : '',
                pinnedByUid:
                  typeof data.pinnedByUid === 'string' ? data.pinnedByUid : '',
                visibility: 'public',
                updatedAtMs,
              };
            });
            setChatPins(nextPins);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, 'chatPins');
            } catch {
              // Non-fatal listener interruption
            }
          }
        );

        if (
          currentUser.emailVerified &&
          isRegistrationViewerEmail(currentUser.email)
        ) {
          unsubRegistryUsers = onSnapshot(
            query(collection(db, 'users'), limit(500)),
            (snap) => {
              const items: Array<{
                uid: string;
                validatorUid: string;
                displayName: string;
                username: string;
                email: string;
                authProvider: 'google' | 'email' | 'username';
                createdAtMs: number;
              }> = [];
              snap.forEach((docItem) => {
                const data = docItem.data() as Record<string, unknown>;
                const createdAtMs =
                  data.createdAt instanceof Timestamp
                    ? data.createdAt.toMillis()
                    : 0;
                const authProvider: 'google' | 'email' | 'username' =
                  data.authProvider === 'google' ||
                  data.authProvider === 'username'
                    ? data.authProvider
                    : 'email';
                items.push({
                  uid: typeof data.uid === 'string' ? data.uid : docItem.id,
                  validatorUid:
                    typeof data.validatorUid === 'string'
                      ? data.validatorUid
                      : '',
                  displayName:
                    typeof data.displayName === 'string'
                      ? data.displayName
                      : 'Validator BossX',
                  username:
                    typeof data.username === 'string' ? data.username : '',
                  email: typeof data.email === 'string' ? data.email : '',
                  authProvider,
                  createdAtMs,
                });
              });
              setRegistryUsers(items);
            },
            (error) => {
              try {
                handleFirestoreError(error, OperationType.LIST, 'users');
              } catch {
                // Non-fatal listener interruption
              }
            }
          );

          unsubRegistryReferrals = onSnapshot(
            query(collection(db, 'referrals'), limit(500)),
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
              setRegistryReferrals(list);
            },
            (error) => {
              try {
                handleFirestoreError(error, OperationType.LIST, 'referrals');
              } catch {
                // Non-fatal listener interruption
              }
            }
          );

          unsubRegistryReferralBonuses = onSnapshot(
            query(collection(db, 'referralBonuses'), limit(1000)),
            (snap) => {
              const list: ReferralBonusRecord[] = [];
              snap.forEach((docItem) => {
                list.push(
                  parseReferralBonusSnapshot(
                    docItem.id,
                    docItem.data() as Record<string, unknown>
                  )
                );
              });
              setRegistryReferralBonuses(list);
            },
            (error) => {
              try {
                handleFirestoreError(error, OperationType.LIST, 'referralBonuses');
              } catch {
                // Non-fatal listener interruption
              }
            }
          );
        }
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
      unsubReferralBonuses?.();
      unsubMyKeyBonuses?.();
      unsubSquarePosts?.();
      unsubChatMessages?.();
      unsubChatPins?.();
      unsubRegistryUsers?.();
      unsubRegistryReferrals?.();
      unsubRegistryReferralBonuses?.();
    };
  }, [
    activateNewValidatorAccount,
    appendLog,
    authReady,
    currentUser,
    registrationVersion,
    setAccessKeys,
    setLogs,
    setNodeState,
    showToast,
  ]);

  const persistMasternodeToCloud = useCallback(async () => {
    if (
      !currentUser ||
      !cloudDataLoaded ||
      pendingRegistration !== null ||
      isPersistingRef.current ||
      isApplyingSnapshotRef.current ||
      Date.now() < quotaCooldownUntilRef.current
    ) {
      return;
    }
    const uid = currentUser.uid;
    const stateDocPath = `masternodeStates/${uid}`;
    const stateRef = doc(db, 'masternodeStates', uid);
    const snapshotState = nodeStateRef.current;
    const snapshotKeys = accessKeysRef.current;
    const snapshotLogs = logsRef.current;
    const payload = serializeMasternodeState(
      uid,
      snapshotState,
      snapshotKeys,
      snapshotLogs
    );
    const targetFingerprint = buildCriticalStateFingerprint(
      snapshotState,
      snapshotKeys,
      snapshotLogs
    );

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
          btcResetApplied: payload.btcResetApplied,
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
      lastPersistedFingerprintRef.current = targetFingerprint;
      lastSavedTimestampRef.current = Date.now();
      quotaToastShownRef.current = false;

      const upline = myUplineRef.current;
      const firstKeyStake =
        payload.accessKeys[0]?.stakeAmount &&
        payload.accessKeys[0].stakeAmount >= 10
          ? payload.accessKeys[0].stakeAmount
          : payload.activeStakeAmount >= 10
            ? payload.activeStakeAmount
            : 0;
      if (
        firstKeyStake >= 10 &&
        upline &&
        upline.rewardStatus === 'pending' &&
        upline.refereeStakeAmount === 0
      ) {
        const referralPath = `referrals/${uid}`;
        const rewardBossx = Number((firstKeyStake * 0.05).toFixed(8));
        try {
          await updateDoc(doc(db, 'referrals', uid), {
            refereeStakeAmount: firstKeyStake,
            rewardBossx,
            updatedAt: serverTimestamp(),
          });
          appendLog(
            'info',
            `Bonus referral 5% Access Key #1 (${rewardBossx.toFixed(8)} BossX) untuk pengundang @${upline.referrerValidatorUid} telah aktif.`
          );
        } catch (refErr) {
          if (isFirestoreQuotaError(refErr)) {
            quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
            return;
          }
          try {
            handleFirestoreError(refErr, OperationType.UPDATE, referralPath);
          } catch {
            // Non-fatal referral bonus sync error
          }
        }
      }

      if (upline && upline.referrerUid && upline.referrerUid !== uid) {
        const cleanRefereeHandle =
          (upline.refereeValidatorUid || userProfileRef.current?.validatorUid || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_\-]/g, '')
            .slice(0, 24) || '101x';
        const cleanRefereeName =
          (upline.refereeDisplayName || userProfileRef.current?.displayName || 'Validator BossX')
            .trim()
            .slice(0, 80) || 'Validator BossX';
        const cleanReferrerHandle =
          upline.referrerValidatorUid
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_\-]/g, '')
            .slice(0, 24) || '001x';
        const cleanReferrerName =
          (upline.referrerDisplayName || 'Validator BossX').trim().slice(0, 80) ||
          'Validator BossX';

        for (
          let slotIndex = 1;
          slotIndex < Math.min(MAX_ACCESS_KEYS, payload.accessKeys.length);
          slotIndex += 1
        ) {
          const keyItem = payload.accessKeys[slotIndex];
          if (!keyItem || keyItem.stakeAmount < 10) continue;
          const bonusId = `${uid}_key_${slotIndex}`;
          if (syncedKeyBonusIdsRef.current.has(bonusId)) continue;
          if (myKeyBonusesRef.current.some((b) => b.id === bonusId)) {
            syncedKeyBonusIdsRef.current.add(bonusId);
            continue;
          }

          const bonusPath = `referralBonuses/${bonusId}`;
          const bonusRef = doc(db, 'referralBonuses', bonusId);
          try {
            const existingBonusSnap = await getDoc(bonusRef);
            if (existingBonusSnap.exists()) {
              syncedKeyBonusIdsRef.current.add(bonusId);
              continue;
            }
            const rewardBossx = Number((keyItem.stakeAmount * 0.05).toFixed(8));
            await setDoc(bonusRef, {
              id: bonusId,
              refereeUid: uid,
              refereeValidatorUid: cleanRefereeHandle,
              refereeDisplayName: cleanRefereeName,
              referrerUid: upline.referrerUid,
              referrerValidatorUid: cleanReferrerHandle,
              referrerDisplayName: cleanReferrerName,
              slotIndex,
              keyId: keyItem.id,
              keyCode: keyItem.code,
              stakeAmount: keyItem.stakeAmount,
              rewardBossx,
              rewardStatus: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            syncedKeyBonusIdsRef.current.add(bonusId);
            appendLog(
              'info',
              `Bonus referral 5% Access Key #${slotIndex + 1} (${rewardBossx.toFixed(8)} BossX) untuk pengundang @${cleanReferrerHandle} telah aktif.`
            );
          } catch (bonusErr) {
            if (isFirestoreQuotaError(bonusErr)) {
              quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
              return;
            }
            try {
              handleFirestoreError(bonusErr, OperationType.CREATE, bonusPath);
            } catch {
              // Non-fatal multi-key referral bonus sync error
            }
          }
        }
      }
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
        if (!quotaToastShownRef.current) {
          quotaToastShownRef.current = true;
          showToast(
            'Kuota tulis harian Firestore habis sementara dan akan reset besok.'
          );
        }
        return;
      }
      try {
        handleFirestoreError(error, OperationType.WRITE, stateDocPath);
      } catch {
        // Keep local session intact and retry on subsequent checkpoint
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
    pendingRegistration,
    showToast,
  ]);

  const criticalStateFingerprint = useMemo(
    () => buildCriticalStateFingerprint(nodeState, accessKeys, logs),
    [nodeState, accessKeys, logs]
  );

  // Sync discrete balance/key/status/claim/trade changes immediately (debounced 600ms)
  useEffect(() => {
    if (
      !currentUser ||
      !cloudDataLoaded ||
      pendingRegistration !== null ||
      isApplyingSnapshotRef.current
    ) {
      return;
    }
    if (criticalStateFingerprint === lastPersistedFingerprintRef.current) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistMasternodeToCloud();
    }, 600);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [
    cloudDataLoaded,
    criticalStateFingerprint,
    currentUser,
    pendingRegistration,
    persistMasternodeToCloud,
  ]);

  // Periodic 60-second checkpoint while running + flush on tab hide/close
  useEffect(() => {
    if (
      !currentUser ||
      !cloudDataLoaded ||
      pendingRegistration !== null ||
      !nodeState.isRunning
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      void persistMasternodeToCloud();
    }, CLOUD_CHECKPOINT_INTERVAL_MS);

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        void persistMasternodeToCloud();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handleVisibilityOrHide);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
    };
  }, [
    cloudDataLoaded,
    currentUser,
    nodeState.isRunning,
    pendingRegistration,
    persistMasternodeToCloud,
  ]);

  const handleCompleteRegistration = useCallback(
    async (
      referralCodeInput: string,
      displayNameInput: string
    ): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {
          ok: false,
          message: 'Sesi autentikasi tidak ditemukan. Silakan login ulang.',
        };
      }

      const activation = await activateNewValidatorAccount(
        currentUser,
        referralCodeInput,
        displayNameInput
      );

      if (!activation.ok) {
        return {ok: false, message: activation.message};
      }

      if (activation.profile) {
        setUserProfile(activation.profile);
      }
      setCloudDataLoaded(false);
      setPendingRegistration(null);
      setRegistrationVersion((prev) => prev + 1);

      return {ok: true, message: activation.message};
    },
    [activateNewValidatorAccount, currentUser]
  );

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

      if (
        invitedReferrals.some(
          (item) => item.referrerValidatorUid === cleanCode || item.refereeValidatorUid === cleanCode
        )
      ) {
        const directDownline = invitedReferrals.find(
          (item) => item.refereeValidatorUid === cleanCode
        );
        if (directDownline) {
          return {
            ok: false,
            message:
              'Tidak dapat menautkan akun downline yang Anda undang sendiri sebagai pengundang (anti self-referral).',
          };
        }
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

          if (invitedReferrals.some((item) => item.refereeUid === referrerUid)) {
            throw new Error(
              'REFERRER_TIDAK_VALID:Tidak dapat menautkan akun yang Anda undang sendiri sebagai pengundang.'
            );
          }

          const stateData = myStateSnap.exists() ? myStateSnap.data() : {};
          const stateKeys = Array.isArray(stateData.accessKeys)
            ? (stateData.accessKeys as Array<{
                id?: unknown;
                code?: unknown;
                stakeAmount?: unknown;
              }>)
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

          return {referrerUid, referrerDisplayName, stateKeys};
        });

        // Also unlock any existing Key #2..#5 bonuses if the user already purchased extra keys before binding
        for (
          let slotIndex = 1;
          slotIndex < Math.min(MAX_ACCESS_KEYS, result.stateKeys.length);
          slotIndex += 1
        ) {
          const extraKey = result.stateKeys[slotIndex];
          const stakeAmt =
            typeof extraKey?.stakeAmount === 'number' ? extraKey.stakeAmount : 0;
          const keyId = typeof extraKey?.id === 'string' ? extraKey.id : '';
          const keyCode = typeof extraKey?.code === 'string' ? extraKey.code : '';
          if (stakeAmt < 10 || !keyId || !keyCode) continue;
          const bonusId = `${currentUser.uid}_key_${slotIndex}`;
          if (syncedKeyBonusIdsRef.current.has(bonusId)) continue;
          try {
            const bonusRef = doc(db, 'referralBonuses', bonusId);
            const bonusSnap = await getDoc(bonusRef);
            if (!bonusSnap.exists()) {
              await setDoc(bonusRef, {
                id: bonusId,
                refereeUid: currentUser.uid,
                refereeValidatorUid: myValidatorHandle,
                refereeDisplayName: myDisplayName,
                referrerUid: result.referrerUid,
                referrerValidatorUid: cleanCode,
                referrerDisplayName: result.referrerDisplayName,
                slotIndex,
                keyId,
                keyCode,
                stakeAmount: stakeAmt,
                rewardBossx: Number((stakeAmt * 0.05).toFixed(8)),
                rewardStatus: 'pending',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            syncedKeyBonusIdsRef.current.add(bonusId);
          } catch {
            // Non-fatal follow-up bonus sync; will retry on next cloud persist
          }
        }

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
    [appendLog, currentUser, invitedReferrals, showToast, userProfile]
  );

  useEffect(() => {
    if (
      !currentUser ||
      !cloudDataLoaded ||
      pendingRegistration !== null ||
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
    pendingRegistration,
    referralLoaded,
    userProfile,
  ]);

  const handleClaimReferralBonus = useCallback(
    async (
      target?:
        | string[]
        | {referralRefereeUids?: string[]; bonusIds?: string[]}
    ): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Silakan login terlebih dahulu.'};
      }

      const targetRefUids = Array.isArray(target)
        ? target
        : target?.referralRefereeUids;
      const targetBonusIds = Array.isArray(target) ? undefined : target?.bonusIds;

      const primaryTargets = invitedReferrals.filter(
        (item) =>
          item.rewardStatus === 'pending' &&
          item.rewardBossx > 0 &&
          item.referrerUid === currentUser.uid &&
          (!targetRefUids || targetRefUids.includes(item.refereeUid)) &&
          (!target || Array.isArray(target) || (target.referralRefereeUids && target.referralRefereeUids.length > 0))
      );

      const extraTargets = referralBonuses.filter(
        (item) =>
          item.rewardStatus === 'pending' &&
          item.rewardBossx > 0 &&
          item.referrerUid === currentUser.uid &&
          (Array.isArray(target)
            ? target.includes(item.refereeUid)
            : !targetBonusIds || targetBonusIds.includes(item.id)) &&
          (!target || Array.isArray(target) || (target.bonusIds && target.bonusIds.length > 0))
      );

      if (primaryTargets.length === 0 && extraTargets.length === 0) {
        return {
          ok: false,
          message: 'Belum ada bonus referral 5% yang siap diklaim.',
        };
      }

      const stateRef = doc(db, 'masternodeStates', currentUser.uid);
      let totalClaimed = 0;
      let claimedCount = 0;

      for (const item of primaryTargets) {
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

      for (const bonusItem of extraTargets) {
        const bonusRef = doc(db, 'referralBonuses', bonusItem.id);
        const bonusPath = `referralBonuses/${bonusItem.id}`;

        try {
          const claimedAmount = await runTransaction(db, async (tx) => {
            const [bonusSnap, stateSnap] = await Promise.all([
              tx.get(bonusRef),
              tx.get(stateRef),
            ]);

            if (!bonusSnap.exists() || !stateSnap.exists()) {
              return 0;
            }

            const bonusData = bonusSnap.data();
            if (
              bonusData.referrerUid !== currentUser.uid ||
              bonusData.rewardStatus !== 'pending'
            ) {
              return 0;
            }

            const rewardAmount = Number(bonusData.rewardBossx ?? 0);
            if (!Number.isFinite(rewardAmount) || rewardAmount <= 0) {
              return 0;
            }

            const currentBossx = Number(stateSnap.data().bossxBalance ?? 0);
            tx.update(stateRef, {
              bossxBalance: Math.max(0, currentBossx + rewardAmount),
              updatedAt: serverTimestamp(),
            });
            tx.update(bonusRef, {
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
            handleFirestoreError(err, OperationType.WRITE, bonusPath);
          } catch (wrappedErr) {
            return {
              ok: false,
              message:
                wrappedErr instanceof Error
                  ? wrappedErr.message
                  : 'Gagal mengklaim bonus referral multi-key.',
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
        `Klaim bonus referral berhasil · +${totalClaimed.toFixed(8)} BossX (${claimedCount} bonus Access Key) masuk ke My Wallet Balance`
      );
      showToast(
        `Berhasil klaim +${totalClaimed.toFixed(8)} BossX bonus referral!`
      );

      return {
        ok: true,
        message: `Berhasil mengklaim ${totalClaimed.toFixed(8)} BossX dari ${claimedCount} bonus Access Key ke My Wallet Balance.`,
      };
    },
    [appendLog, currentUser, invitedReferrals, referralBonuses, showToast]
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

  const isVerifiedOwner = Boolean(
    currentUser?.emailVerified && isPrimaryOwnerEmail(currentUser?.email)
  );

  const canViewRegistrationRegistry = Boolean(
    currentUser?.emailVerified && isRegistrationViewerEmail(currentUser?.email)
  );

  const registrationRegistry = useMemo<RegisteredValidatorRecord[]>(() => {
    if (!canViewRegistrationRegistry) return [];

    const referralByReferee = new Map<string, ReferralRecord>();
    for (const refItem of registryReferrals) {
      referralByReferee.set(refItem.refereeUid, refItem);
    }

    const extraBonusesByReferee = new Map<string, ReferralBonusRecord[]>();
    for (const bonusItem of registryReferralBonuses) {
      const list = extraBonusesByReferee.get(bonusItem.refereeUid) ?? [];
      list.push(bonusItem);
      extraBonusesByReferee.set(bonusItem.refereeUid, list);
    }

    const canonicalEmailByUid = new Map<string, string>();
    for (const userItem of registryUsers) {
      if (userItem.email) {
        canonicalEmailByUid.set(
          userItem.uid,
          normalizeEmailCanonical(userItem.email)
        );
      }
    }

    const merged = new Map<string, RegisteredValidatorRecord>();
    for (const userItem of registryUsers) {
      const refItem = referralByReferee.get(userItem.uid);
      const extraBonuses = extraBonusesByReferee.get(userItem.uid) ?? [];
      const firstKeyCount = refItem && refItem.refereeStakeAmount >= 10 ? 1 : 0;
      const accessKeyCount = firstKeyCount + extraBonuses.length;
      const totalStakeAmount =
        (refItem?.refereeStakeAmount ?? 0) +
        extraBonuses.reduce((sum, b) => sum + b.stakeAmount, 0);
      const totalBonusBossx =
        (refItem?.rewardBossx ?? 0) +
        extraBonuses.reduce((sum, b) => sum + b.rewardBossx, 0);
      const hasPendingBonus =
        Boolean(
          refItem && refItem.rewardBossx > 0 && refItem.rewardStatus === 'pending'
        ) || extraBonuses.some((b) => b.rewardStatus === 'pending');

      const myCanonicalEmail = userItem.email
        ? normalizeEmailCanonical(userItem.email)
        : '';
      const refCanonicalEmail = refItem?.referrerUid
        ? (canonicalEmailByUid.get(refItem.referrerUid) ?? '')
        : '';
      const isSuspectedSelfReferral = Boolean(
        refItem?.referrerUid &&
          (refItem.referrerUid === userItem.uid ||
            (myCanonicalEmail !== '' &&
              refCanonicalEmail !== '' &&
              myCanonicalEmail === refCanonicalEmail))
      );

      const effectiveCreatedAtMs =
        userItem.createdAtMs > 0
          ? userItem.createdAtMs
          : (refItem?.createdAtMs ?? 0);
      merged.set(userItem.uid, {
        uid: userItem.uid,
        validatorUid:
          userItem.validatorUid || refItem?.refereeValidatorUid || '-',
        displayName:
          userItem.displayName || refItem?.refereeDisplayName || 'Validator BossX',
        username: userItem.username,
        email: userItem.email,
        authProvider: userItem.authProvider,
        createdAtMs: effectiveCreatedAtMs,
        createdAtText:
          effectiveCreatedAtMs > 0
            ? formatLogTimestamp(new Date(effectiveCreatedAtMs))
            : '-',
        referrerUid: refItem?.referrerUid ?? '',
        referrerValidatorUid: refItem?.referrerValidatorUid ?? '',
        referrerDisplayName: refItem?.referrerDisplayName ?? '',
        refereeStakeAmount: Number(totalStakeAmount.toFixed(8)),
        accessKeyCount,
        totalBonusBossx: Number(totalBonusBossx.toFixed(8)),
        isSuspectedSelfReferral,
        rewardStatus: !refItem
          ? 'none'
          : hasPendingBonus
            ? 'pending'
            : accessKeyCount > 0
              ? 'claimed'
              : 'pending',
      });
    }

    for (const refItem of registryReferrals) {
      if (merged.has(refItem.refereeUid)) continue;
      const extraBonuses = extraBonusesByReferee.get(refItem.refereeUid) ?? [];
      const firstKeyCount = refItem.refereeStakeAmount >= 10 ? 1 : 0;
      const accessKeyCount = firstKeyCount + extraBonuses.length;
      const totalStakeAmount =
        refItem.refereeStakeAmount +
        extraBonuses.reduce((sum, b) => sum + b.stakeAmount, 0);
      const totalBonusBossx =
        refItem.rewardBossx +
        extraBonuses.reduce((sum, b) => sum + b.rewardBossx, 0);
      const hasPendingBonus =
        (refItem.rewardBossx > 0 && refItem.rewardStatus === 'pending') ||
        extraBonuses.some((b) => b.rewardStatus === 'pending');

      merged.set(refItem.refereeUid, {
        uid: refItem.refereeUid,
        validatorUid: refItem.refereeValidatorUid || '-',
        displayName: refItem.refereeDisplayName || 'Validator BossX',
        username: '',
        email: '',
        authProvider: 'email',
        createdAtMs: refItem.createdAtMs,
        createdAtText: refItem.createdAtText,
        referrerUid: refItem.referrerUid,
        referrerValidatorUid: refItem.referrerValidatorUid,
        referrerDisplayName: refItem.referrerDisplayName,
        refereeStakeAmount: Number(totalStakeAmount.toFixed(8)),
        accessKeyCount,
        totalBonusBossx: Number(totalBonusBossx.toFixed(8)),
        isSuspectedSelfReferral: refItem.referrerUid === refItem.refereeUid,
        rewardStatus: hasPendingBonus
          ? 'pending'
          : accessKeyCount > 0
            ? 'claimed'
            : refItem.rewardStatus,
      });
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
  }, [
    canViewRegistrationRegistry,
    registryReferralBonuses,
    registryReferrals,
    registryUsers,
  ]);

  const handleSendChatMessage = useCallback(
    async ({
      channelId,
      content,
      replyTo,
    }: {
      channelId: ChatChannelId;
      content: string;
      replyTo?: {
        id: string;
        authorValidatorUid: string;
        content: string;
      } | null;
    }): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Sesi login tidak ditemukan.'};
      }
      const now = Date.now();
      const elapsedMs = now - lastChatSentAtRef.current;
      if (elapsedMs < 4000) {
        const waitSec = Math.ceil((4000 - elapsedMs) / 1000);
        return {
          ok: false,
          message: `Mohon tunggu ${waitSec} detik sebelum mengirim pesan berikutnya.`,
        };
      }

      const trimmedContent = content.trim().slice(0, 400);
      if (!trimmedContent) {
        return {ok: false, message: 'Pesan tidak boleh kosong.'};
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
      const authorIsOwner = Boolean(
        currentUser.emailVerified && isPrimaryOwnerEmail(currentUser.email)
      );

      const safeReplyId = replyTo?.id
        ? replyTo.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128)
        : '';
      const safeReplyUid =
        safeReplyId && replyTo?.authorValidatorUid
          ? replyTo.authorValidatorUid
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_\-]/g, '')
              .slice(0, 24)
          : '';
      const safeReplySnippet =
        safeReplyId && replyTo?.content
          ? replyTo.content.replace(/\s+/g, ' ').trim().slice(0, 120)
          : '';

      const messageId = `chat_${now}_${getRandomHex(8)}`;
      const msgPath = `chatMessages/${messageId}`;
      lastChatSentAtRef.current = now;

      try {
        await setDoc(doc(db, 'chatMessages', messageId), {
          id: messageId,
          channelId,
          authorUid: currentUser.uid,
          authorValidatorUid,
          authorDisplayName,
          authorPhotoURL,
          authorIsOwner,
          content: trimmedContent,
          replyToId: safeReplyId,
          replyToAuthorUid: safeReplyUid,
          replyToSnippet: safeReplySnippet,
          visibility: 'public',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {ok: true, message: 'Pesan terkirim.'};
      } catch (err) {
        lastChatSentAtRef.current = 0;
        if (isFirestoreQuotaError(err)) {
          return {
            ok: false,
            message: 'Batas kuota cloud harian sementara penuh. Coba lagi nanti.',
          };
        }
        try {
          handleFirestoreError(err, OperationType.CREATE, msgPath);
        } catch {
          return {ok: false, message: 'Gagal mengirim pesan ke Chat Room.'};
        }
        return {ok: false, message: 'Gagal mengirim pesan ke Chat Room.'};
      }
    },
    [currentUser, theme, userProfile]
  );

  const handleDeleteChatMessage = useCallback(
    async (messageId: string): Promise<{ok: boolean; message: string}> => {
      if (!currentUser || !messageId) {
        return {ok: false, message: 'Tidak diizinkan menghapus pesan.'};
      }
      const msgPath = `chatMessages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'chatMessages', messageId));
        showToast('Pesan dihapus dari Chat Room.');
        return {ok: true, message: 'Pesan berhasil dihapus.'};
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, msgPath);
        } catch {
          return {ok: false, message: 'Gagal menghapus pesan.'};
        }
        return {ok: false, message: 'Gagal menghapus pesan.'};
      }
    },
    [currentUser, showToast]
  );

  const handlePinChatMessage = useCallback(
    async ({
      channelId,
      messageId,
      authorValidatorUid,
      authorDisplayName,
      content,
    }: {
      channelId: ChatChannelId;
      messageId?: string;
      authorValidatorUid?: string;
      authorDisplayName?: string;
      content: string;
    }): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Sesi login tidak ditemukan.'};
      }
      if (!currentUser.emailVerified || !isPrimaryOwnerEmail(currentUser.email)) {
        return {
          ok: false,
          message: 'Hanya Master Owner (001x) terverifikasi yang dapat menyematkan pengumuman.',
        };
      }
      const trimmedContent = content.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!trimmedContent) {
        return {ok: false, message: 'Teks pengumuman pin tidak boleh kosong.'};
      }

      const safeMessageId = messageId
        ? messageId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128)
        : '';
      const safeAuthorUid = (authorValidatorUid || '001x')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_\-]/g, '')
        .slice(0, 24);
      const safeAuthorName =
        (authorDisplayName || 'Master Owner').trim().slice(0, 80) ||
        'Master Owner';

      const pinPath = `chatPins/${channelId}`;
      try {
        await setDoc(doc(db, 'chatPins', channelId), {
          channelId,
          messageId: safeMessageId,
          authorValidatorUid: safeAuthorUid,
          authorDisplayName: safeAuthorName,
          content: trimmedContent,
          pinnedByUid: currentUser.uid,
          visibility: 'public',
          updatedAt: serverTimestamp(),
        });
        showToast(`Pengumuman disematkan di #${channelId}.`);
        return {ok: true, message: 'Pengumuman berhasil disematkan.'};
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, pinPath);
        } catch {
          return {ok: false, message: 'Gagal menyematkan pengumuman.'};
        }
        return {ok: false, message: 'Gagal menyematkan pengumuman.'};
      }
    },
    [currentUser, showToast]
  );

  const handleUnpinChatMessage = useCallback(
    async (channelId: ChatChannelId): Promise<{ok: boolean; message: string}> => {
      if (!currentUser) {
        return {ok: false, message: 'Sesi login tidak ditemukan.'};
      }
      if (!currentUser.emailVerified || !isPrimaryOwnerEmail(currentUser.email)) {
        return {
          ok: false,
          message: 'Hanya Master Owner (001x) yang dapat melepas pengumuman.',
        };
      }
      const pinPath = `chatPins/${channelId}`;
      try {
        await deleteDoc(doc(db, 'chatPins', channelId));
        showToast(`Sematkan di #${channelId} dilepas.`);
        return {ok: true, message: 'Sematkan pengumuman dilepas.'};
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, pinPath);
        } catch {
          return {ok: false, message: 'Gagal melepas pengumuman.'};
        }
        return {ok: false, message: 'Gagal melepas pengumuman.'};
      }
    },
    [currentUser, showToast]
  );

  return {
    authReady,
    currentUser,
    userProfile,
    pendingRegistration,
    cloudDataLoaded,
    fatalError,
    theme,
    handleSetTheme,
    authIntentRef,
    p2pTransfers,
    myUpline,
    invitedReferrals,
    referralBonuses,
    squarePosts,
    chatMessages,
    chatPins,
    isVerifiedOwner,
    canViewRegistrationRegistry,
    registrationRegistry,
    handleCompleteRegistration,
    handleSignOut,
    handleLookupP2PRecipient,
    handleSendP2PTransfer,
    handleBindReferrer,
    handleClaimReferralBonus,
    handlePublishSquarePost,
    handleDeleteSquarePost,
    handleSendChatMessage,
    handleDeleteChatMessage,
    handlePinChatMessage,
    handleUnpinChatMessage,
  };
}
