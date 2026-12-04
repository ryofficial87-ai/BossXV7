# Security Specification — BossX Masternode

## Data Invariants

1. **Identity Isolation (`users/{userId}`)**:
   - Every profile document is keyed strictly by `request.auth.uid` and must have `uid == request.auth.uid` and `uid == userId`.
   - New non-owner registrations must atomically create `/referrals/{userId}` in the same transaction (`existsAfter`), ensuring every newly onboarded validator has an active referrer in `validatorDirectory`.
   - No unauthenticated reads or cross-user reads/writes are permitted for regular validators (PII such as `email` is isolated from other users; only `isRegistrationViewerVerified()` may list/read registrations for owner audit).
   - `uid`, `authProvider`, and `createdAt` are immutable after creation.
   - `createdAt` and `updatedAt` must equal `request.time`.

2. **Public `@uid` Handle Directory (`validatorDirectory/{validatorUid}`)**:
   - Contains strictly non-PII lookup fields (`uid`, `validatorUid`, `displayName`, `photoURL`, `updatedAt`).
   - Only direct `get` lookups by signed-in users are allowed (`allow list: if false` prevents scraping).
   - Only the owning Firebase user (`uid == request.auth.uid`) may create or update their directory entry; `uid` and `validatorUid` are immutable after creation.

3. **Masternode Ownership (`masternodeStates/{userId}`)**:
   - Every masternode state document is keyed strictly by `request.auth.uid` and must have `ownerId == request.auth.uid` and `ownerId == userId`.
   - No `list` queries or cross-user reads/writes are permitted.
   - All numeric balances and counters must be non-negative numbers (`>= 0`, including `bossxBalance`, `usdtBalance`, `btcBalance`).
   - All bounded arrays (`dailyActivations <= 90`, `claimHistory <= 100`, `accessKeys <= 5`, `logs <= 120`, `depositHistory <= 100`, `withdrawalHistory <= 100`, `marketHistory <= 100`) enforce strict size caps.

4. **Peer-to-Peer BOSSX Transfers (`p2pTransfers/{transferId}`)**:
   - Only authenticated participants (`senderUid == request.auth.uid || recipientUid == request.auth.uid`) may `get` or `list` matching transfer records.
   - Sender cannot transfer to themselves (`recipientUid != senderUid`), `asset` must equal `'BOSSX'`, and `amount` must be bounded (`>= 0.01 && <= 100000000`).
   - Creating a P2P transfer atomically enforces that the recipient exists in `validatorDirectory` and the sender's `masternodeStates` balance decreases by at least `amount` in the same transaction (`getAfter`).
   - Claiming a P2P transfer is strictly one-way (`status: 'sent' -> 'claimed'`), allowed only by `recipientUid`, and atomically enforces the recipient's balance increases by at most `amount`. Once `'claimed'`, the document is terminally locked.

5. **Referral Program (`referrals/{userId}` & `referralBonuses/{bonusId}`)**:
   - Keyed strictly by `refereeUid` (`userId == request.auth.uid` on create) so each account can bind at most one immutable referrer.
   - Self-referral is forbidden (`referrerUid != refereeUid`) and `referrerValidatorUid` must resolve to `referrerUid` in `validatorDirectory`.
   - `rewardBossx` is strictly `5%` of `refereeStakeAmount` (`rewardBossx == refereeStakeAmount * 0.05` within floating-point tolerance) verified against the referee's `masternodeStates/{userId}` Access Key stake.
   - Referee may update `refereeStakeAmount` and `rewardBossx` at most once (from `0 -> stakeAmount >= 10`) while `rewardStatus == 'pending'` for Key #1.
   - For subsequent Access Keys (#2 to #5, `slotIndex` in `1..4`), `referralBonuses/{refereeUid}_key_{slotIndex}` is keyed deterministically, verifies matching `referrals/{refereeUid}` upline, verifies `masternodeStates/{refereeUid}.accessKeys[slotIndex]` stake & `keyId`, and locks `rewardStatus` after `'claimed'`.
   - Claiming the bonus transitions `rewardStatus: 'pending' -> 'claimed'` strictly for `referrerUid` when `rewardBossx > 0`, atomically checking `getAfter` on `masternodeStates/{referrerUid}.bossxBalance`.
   - Reads (`get`, `list`) are restricted to `refereeUid == request.auth.uid || referrerUid == request.auth.uid`, plus `isRegistrationViewerVerified()` for global registration auditing.

6. **BossX Square Community Feed (`squarePosts/{postId}`)**:
   - Every community insight post must satisfy `isValidSquarePost(data)` with bounded content (`1..500` chars), allowed `sentiment` (`bullish | bearish | neutral`), allowed `assetTag` (`BOSSX | BTC | ETH | BNB | SOL | TRX | GENERAL`), `visibility == 'public'`, and `createdAt == request.time && updatedAt == request.time`.
   - Reads (`get`, `list`) require authentication (`isSignedIn()`) and explicitly enforce `visibility == 'public'`.
   - Posts are immutable (`allow update: if false`) and may only be created or deleted by their owning author (`authorUid == request.auth.uid`).

7. **Sequential Validator UID Counter (`systemCounters/validatorUid`)**:
   - Only `counterId == 'validatorUid'` is readable via `get` by signed-in users (`allow list: if false`, `allow delete: if false`).
   - `create` and `update` are strictly gated atomically on new user onboarding (`!exists(/users/{uid}) && existsAfter(/users/{uid})`), preventing any existing user from resetting or inflating the sequence.
   - `nextNumber` must be an integer `>= 102`, advancing monotonically by `1..10` per new registration and stamped with `request.time`.

8. **BossX Chat Room (`chatMessages/{messageId}` & `chatPins/{channelId}`)**:
   - Messages must satisfy `isValidChatMessage(data)` with bounded content (`1..400` chars), allowed `channelId` (`umum | market | node | p2p`), `authorUid == request.auth.uid`, optional bounded reply metadata, `visibility == 'public'`, and `createdAt == request.time && updatedAt == request.time`.
   - Owner badge integrity: `authorIsOwner` may only be `true` when `isPrimaryOwnerVerified()` (`email_verified == true` and email in verified owner list), preventing privilege/badge spoofing by non-owner accounts.
   - Messages are immutable (`allow update: if false`) and may only be deleted by the owning author or verified primary owner.
   - Channel pins (`chatPins/{channelId}`) may be read by signed-in users (`visibility == 'public'`), and created/updated/deleted strictly by `isPrimaryOwnerVerified()`.

## Dirty Dozen Payloads (Must Return `PERMISSION_DENIED`)

1. Unauthenticated read on `/users/userA`: `auth: null` -> DENIED.
2. Unauthenticated write on `/users/userA`: `auth: null` -> DENIED.
3. Cross-user read on `/users/userB` as `userA` -> DENIED.
4. Collection list query on `/users` as `userA` -> DENIED.
5. Identity spoofing on create `/users/userA` with `{ uid: "userB", ... }` -> DENIED.
6. Shadow field injection on create `/users/userA` with `{ ..., role: "admin", isAdmin: true }` -> DENIED.
7. Client timestamp forgery on create `/users/userA` with `createdAt: "2020-01-01"` -> DENIED.
8. Immutable field mutation on update `/users/userA` changing `createdAt` or `uid` -> DENIED.
9. Oversized path ID `/users/${'a'.repeat(200)}` -> DENIED (`isValidId`).
10. Cross-user write on `/masternodeStates/userB` as `userA` -> DENIED.
11. Negative balance injection on `/masternodeStates/userA` (`bossxBalance: -500`) -> DENIED.
12. Unbounded array injection on `/masternodeStates/userA` (`logs` length > 120) -> DENIED.
13. Collection list query on `/validatorDirectory` to scrape all `@uid` handles -> DENIED (`allow list: if false`).
14. Creating `/p2pTransfers/tx1` without deducting `amount` from sender `masternodeStates` or claiming an already `'claimed'` P2P transfer -> DENIED.
15. Creating or updating `/referrals/userA` with `referrerUid == "userA"` (self-referral) or `rewardBossx` exceeding 5% of `masternodeStates/userA` stake -> DENIED.
16. Re-claiming an already `'claimed'` referral document `/referrals/userB` -> DENIED.
17. Creating `/squarePosts/post1` with `authorUid != request.auth.uid`, updating any `/squarePosts/{postId}`, or deleting another user's post -> DENIED.
18. Updating `/systemCounters/validatorUid` after `/users/{uid}` already exists, or decrementing `nextNumber` below `102` -> DENIED.
19. Creating `/chatMessages/msg1` with `authorIsOwner: true` as a non-owner account, deleting another user's message as a non-owner, or mutating `/chatPins/umum` as a non-owner -> DENIED.

