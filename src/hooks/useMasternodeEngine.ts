import {useCallback, useEffect, useRef, useState} from 'react';
import type {
  AccessKeyItem,
  ClaimRecord,
  DailyActivationRecord,
  DepositAsset,
  EngineLogEntry,
  InternalMarketPair,
  LogLevel,
  MarketOrderRecord,
  MarketOrderSide,
  MarketOrderType,
  WithdrawalRecord,
} from '../types/masternode';
import {
  CONTRACT_DURATION_SECONDS,
  DEFAULT_NODE_STATE,
  MAX_ACCESS_KEYS,
  advanceMultiKeyRewardSeconds,
  calculateRewardPerSecond,
  createLogEntry,
  findFirstSixAmAfter,
  flushKeysSessionToPending,
  formatDateKey,
  formatDelayDuration,
  formatLogTimestamp,
  generateAccessKeyCode,
  getDefaultLogs,
  getRandomHex,
  refreshAccessKeysRemaining,
  summarizeAccessKeys,
  type KeyAutoClaimBreakdown,
  type NodeState,
} from '../utils/masternodeEngine';

interface UseMasternodeEngineOptions {
  showToast: (message: string) => void;
}

export function useMasternodeEngine({showToast}: UseMasternodeEngineOptions) {
  const [nodeState, setNodeState] = useState<NodeState>(DEFAULT_NODE_STATE);
  const [accessKeys, setAccessKeys] = useState<AccessKeyItem[]>([]);
  const [logs, setLogs] = useState<EngineLogEntry[]>(getDefaultLogs);

  const nodeStateRef = useRef(nodeState);
  nodeStateRef.current = nodeState;
  const accessKeysRef = useRef(accessKeys);
  accessKeysRef.current = accessKeys;
  const logsRef = useRef(logs);
  logsRef.current = logs;

  const tickCountRef = useRef(0);
  const shareCountRef = useRef(1);
  const blockHeightRef = useRef(894210);

  const appendLog = useCallback(
    (level: LogLevel, message: string, atDate: Date = new Date()) => {
      setLogs((prev) =>
        [...prev, createLogEntry(level, message, atDate)].slice(-120)
      );
    },
    []
  );

  const appendAutoClaimLogs = useCallback(
    (keyBreakdowns: KeyAutoClaimBreakdown[]) => {
      for (const item of keyBreakdowns) {
        const startMin = String(item.prevAutoClaimCount + 1).padStart(4, '0');
        const endMin = String(item.newAutoClaimCount).padStart(4, '0');
        const cycleTag =
          item.cycles === 1 ? `#${endMin}` : `#${startMin}-#${endMin}`;
        const shortCode =
          item.code.length > 10
            ? `${item.code.slice(0, 6)}...${item.code.slice(-4)}`
            : item.code;

        appendLog(
          'success',
          `Auto-claim cycle ${cycleTag} · Key #${item.slotNumber} (${shortCode}) done +${item.amount.toFixed(8)} BossX Token dipindahkan ke Reward Validasi · #${item.keyTotalAutoClaimed.toFixed(8)} BossX Token`,
          new Date(item.completedAtMs)
        );
      }
    },
    [appendLog]
  );

  const hasContractTimeRemaining = nodeState.remainingSeconds > 0;

  useEffect(() => {
    if (!nodeState.hasStarted || !hasContractTimeRemaining) return;

    const processTick = () => {
      const prev = nodeStateRef.current;
      const prevKeys = accessKeysRef.current;
      const prevSummary = summarizeAccessKeys(prevKeys, Date.now());
      if (!prev.hasStarted && !prevSummary.anyHasStarted) return;

      const nowMs = Date.now();
      const updatedKeys = refreshAccessKeysRemaining(prevKeys, nowMs);
      const nextSummary = summarizeAccessKeys(updatedKeys, nowMs);

      const newlyExpiredKeys = updatedKeys.filter((nextKey) => {
        if (nextKey.status !== 'redeemed') return false;
        const prevKey = prevKeys.find((k) => k.id === nextKey.id);
        const prevRem =
          typeof prevKey?.remainingSeconds === 'number'
            ? prevKey.remainingSeconds
            : CONTRACT_DURATION_SECONDS;
        return prevRem > 0 && (nextKey.remainingSeconds ?? 0) <= 0;
      });

      const nextRemainingSeconds = nextSummary.redeemedKeys.length > 0
        ? nextSummary.maxRemainingSeconds
        : prev.remainingSeconds;
      const allContractsExpired =
        nextSummary.redeemedKeys.length > 0
          ? nextSummary.activeKeys.length === 0
          : nextRemainingSeconds <= 0;

      if (!prev.isRunning) {
        const keysChanged =
          newlyExpiredKeys.length > 0 ||
          updatedKeys.some((k, idx) => k.remainingSeconds !== prevKeys[idx]?.remainingSeconds);
        if (keysChanged) {
          setAccessKeys(updatedKeys);
        }
        if (
          nextRemainingSeconds !== prev.remainingSeconds ||
          nextSummary.totalActiveStake !== prev.activeStakeAmount
        ) {
          setNodeState((curr) => ({
            ...curr,
            activeStakeAmount:
              nextSummary.redeemedKeys.length > 0
                ? nextSummary.totalActiveStake
                : curr.activeStakeAmount,
            activeKeyCode:
              nextSummary.latestRedeemedCode ?? curr.activeKeyCode,
            remainingSeconds: nextRemainingSeconds,
          }));
        }
        for (const expKey of newlyExpiredKeys) {
          appendLog(
            'warning',
            `Kontrak Access Key ${expKey.code} (Stake ${expKey.stakeAmount.toFixed(2)} BossX) berdurasi 40.000.000 detik telah berakhir (selesai tanpa pengembalian pokok).`
          );
        }
        if (newlyExpiredKeys.length > 0) {
          showToast(
            allContractsExpired
              ? 'Seluruh masa kontrak 40.000.000 detik telah berakhir.'
              : 'Kontrak 1 Access Key telah berakhir.'
          );
        }
        return;
      }

      const fromMs = prev.lastTickAt ?? nowMs - 1000;
      const sixAmBoundary = findFirstSixAmAfter(fromMs, nowMs);

      if (sixAmBoundary !== null) {
        const accrued = advanceMultiKeyRewardSeconds({
          prev,
          keys: prevKeys,
          fromMs,
          toMs: sixAmBoundary,
        });
        const flushedKeys = refreshAccessKeysRemaining(
          flushKeysSessionToPending(accrued.updatedKeys),
          nowMs
        );
        const sixAmSummary = summarizeAccessKeys(accrued.updatedKeys, sixAmBoundary);
        const finalPending = Number(
          (accrued.pendingReward + accrued.sessionReward).toFixed(10)
        );
        const nextAutoClaimCount = prev.autoClaimCount + accrued.autoClaimedCycles;
        const nextTotalAutoClaimed = Number(
          (
            prev.totalAutoClaimed +
            accrued.autoClaimedTotal +
            accrued.expiredFlushedTotal +
            accrued.sessionReward
          ).toFixed(10)
        );

        setAccessKeys(flushedKeys);
        setNodeState({
          ...prev,
          activeKeyCode: nextSummary.latestRedeemedCode ?? prev.activeKeyCode,
          activeStakeAmount:
            nextSummary.redeemedKeys.length > 0
              ? nextSummary.totalActiveStake
              : prev.activeStakeAmount,
          isRunning: false,
          remainingSeconds:
            nextSummary.redeemedKeys.length > 0
              ? nextSummary.maxRemainingSeconds
              : sixAmSummary.maxRemainingSeconds,
          sessionReward: 0,
          pendingReward: finalPending,
          autoClaimSeconds: 60,
          autoClaimCount: nextAutoClaimCount,
          totalAutoClaimed: nextTotalAutoClaimed,
          lastTickAt: sixAmBoundary,
          lastStoppedAtMs: sixAmBoundary,
        });

        for (const expKey of newlyExpiredKeys) {
          appendLog(
            'warning',
            `Kontrak Access Key ${expKey.code} (Stake ${expKey.stakeAmount.toFixed(2)} BossX) berdurasi 40.000.000 detik telah berakhir (selesai tanpa pengembalian pokok).`
          );
        }

        if (accrued.keyBreakdowns.length > 0) {
          appendAutoClaimLogs(accrued.keyBreakdowns);
        }

        appendLog(
          'warning',
          `Auto-stop harian pukul 06:00:00 tercapai · validasi berhenti otomatis · ${accrued.sessionReward.toFixed(8)} BossX dipindah ke Reward Validasi · Masa Berlaku Validasi tetap berjalan mundur`,
          new Date(sixAmBoundary)
        );
        showToast(
          'Validasi berhenti otomatis pukul 06:00:00. Klik Power ON lagi untuk lanjut.'
        );
        return;
      }

      const elapsedSeconds = Math.max(0, Math.floor((nowMs - fromMs) / 1000));
      if (elapsedSeconds === 0 && !allContractsExpired && newlyExpiredKeys.length === 0) {
        return;
      }

      const accrued = advanceMultiKeyRewardSeconds({
        prev,
        keys: prevKeys,
        fromMs,
        toMs: nowMs,
      });
      const finalKeys = allContractsExpired
        ? flushKeysSessionToPending(accrued.updatedKeys)
        : accrued.updatedKeys;
      const nextAutoClaimCount = prev.autoClaimCount + accrued.autoClaimedCycles;
      const nextTotalAutoClaimed = Number(
        (
          prev.totalAutoClaimed +
          accrued.autoClaimedTotal +
          accrued.expiredFlushedTotal +
          (allContractsExpired ? accrued.sessionReward : 0)
        ).toFixed(10)
      );

      setAccessKeys(finalKeys);
      setNodeState({
        ...prev,
        activeKeyCode: nextSummary.latestRedeemedCode ?? prev.activeKeyCode,
        activeStakeAmount:
          nextSummary.redeemedKeys.length > 0
            ? nextSummary.totalActiveStake
            : prev.activeStakeAmount,
        isRunning: !allContractsExpired,
        remainingSeconds: nextRemainingSeconds,
        sessionReward: allContractsExpired ? 0 : accrued.sessionReward,
        pendingReward: allContractsExpired
          ? Number((accrued.pendingReward + accrued.sessionReward).toFixed(10))
          : accrued.pendingReward,
        autoClaimSeconds: allContractsExpired ? 60 : accrued.autoClaimSeconds,
        autoClaimCount: nextAutoClaimCount,
        totalAutoClaimed: nextTotalAutoClaimed,
        lastTickAt: nowMs,
      });

      for (const expKey of newlyExpiredKeys) {
        appendLog(
          'warning',
          `Kontrak Access Key ${expKey.code} (Stake ${expKey.stakeAmount.toFixed(2)} BossX) berdurasi 40.000.000 detik telah berakhir (selesai tanpa pengembalian pokok).`
        );
      }

      if (accrued.keyBreakdowns.length > 0) {
        appendAutoClaimLogs(accrued.keyBreakdowns);
      }

      if (allContractsExpired) {
        appendLog(
          'warning',
          'Seluruh masa berlaku validasi 40.000.000 detik telah habis · semua kontrak selesai.'
        );
        showToast('Seluruh masa kontrak 40.000.000 detik telah berakhir.');
        return;
      }

      if (newlyExpiredKeys.length > 0) {
        showToast(
          `Kontrak ${newlyExpiredKeys.length} Access Key berakhir. Slot lain yang masih aktif tetap berjalan.`
        );
      }

      tickCountRef.current += 1;
      const tickNum = tickCountRef.current;
      const rewardRate =
        nextSummary.redeemedKeys.length > 0
          ? nextSummary.totalRewardPerSecond
          : calculateRewardPerSecond(prev.activeStakeAmount);
      const hashrateVal = 46.2 + Math.random() * 4.5;
      const hashrate = hashrateVal.toFixed(2);
      const latency = Math.floor(14 + Math.random() * 19);

      if (tickNum % 15 === 0) {
        const acceptedTotal = Math.max(0, shareCountRef.current - 1);
        const temp = Math.floor(58 + Math.random() * 6);
        const fanRpm = Math.floor(3950 + Math.random() * 350);
        appendLog(
          'info',
          `Engine stats · slots=${nextSummary.activeKeys.length}/${MAX_ACCESS_KEYS} · avg=${hashrate} MH/s · accepted=${acceptedTotal} (100.0%) · ping=${latency}ms · temp=${temp}°C · fan=${fanRpm} RPM · pending=${accrued.pendingReward.toFixed(8)} BossX`
        );
      } else if (tickNum % 9 === 0) {
        blockHeightRef.current += 1;
        appendLog(
          'info',
          `Stratum detected new block · job=${getRandomHex(8)} · height=${blockHeightRef.current.toLocaleString('en-US')} · diff=1024 · nbits=1a03a7b4`
        );
      } else if (tickNum % 3 === 0) {
        const shareNo = String(shareCountRef.current).padStart(4, '0');
        shareCountRef.current += 1;
        appendLog(
          'success',
          `Share #${shareNo} accepted (${latency}ms) · diff=1024 · nonce=0x${getRandomHex(8)} · ${hashrate} MH/s · +${(rewardRate * 3).toFixed(8)} BossX`
        );
      }
    };

    processTick();
    const interval = window.setInterval(processTick, 1000);
    return () => window.clearInterval(interval);
  }, [
    nodeState.hasStarted,
    nodeState.isRunning,
    hasContractTimeRemaining,
    appendLog,
    appendAutoClaimLogs,
    showToast,
  ]);

  const handleGenerateKey = useCallback(
    (
      stakeAmount: number
    ): {ok: boolean; message: string; keyItem?: AccessKeyItem} => {
      if (accessKeysRef.current.length >= MAX_ACCESS_KEYS) {
        appendLog(
          'error',
          `Pembelian Access Key ditolak · batas maksimal ${MAX_ACCESS_KEYS} Access Key per akun telah tercapai.`
        );
        showToast(`Batas maksimal ${MAX_ACCESS_KEYS} Access Key per akun tercapai.`);
        return {
          ok: false,
          message: `Setiap akun maksimal memiliki ${MAX_ACCESS_KEYS} Access Key.`,
        };
      }

      const fee = 1;
      if (!Number.isFinite(stakeAmount) || stakeAmount < 10) {
        appendLog(
          'error',
          'Pembelian Access Key gagal · minimal stake adalah 10 BossX.'
        );
        return {
          ok: false,
          message: 'Minimal stake untuk generate Access Key adalah 10 BossX.',
        };
      }

      const totalCost = stakeAmount + fee;
      const currentBalance = nodeStateRef.current.bossxBalance;
      if (currentBalance < totalCost) {
        appendLog(
          'error',
          `Pembelian Access Key gagal · saldo tidak cukup (butuh ${totalCost.toFixed(2)} BossX).`
        );
        return {
          ok: false,
          message: `Saldo BossX tidak cukup. Dibutuhkan ${totalCost.toFixed(2)} BossX (termasuk fee 1.00 BossX).`,
        };
      }

      const slotNumber = accessKeysRef.current.length + 1;
      const newKey: AccessKeyItem = {
        id: `${Date.now()}-${getRandomHex(6)}`,
        code: generateAccessKeyCode(25),
        stakeAmount,
        fee,
        status: 'unused',
        createdAt: formatLogTimestamp(new Date()),
        contractStartedAt: null,
        remainingSeconds: CONTRACT_DURATION_SECONDS,
        hasStarted: false,
        autoClaimSeconds: 60,
        autoClaimCount: 0,
        totalAutoClaimed: 0,
        sessionReward: 0,
      };

      setNodeState((prev) => ({
        ...prev,
        bossxBalance: Number(Math.max(0, prev.bossxBalance - totalCost).toFixed(8)),
      }));
      setAccessKeys((prev) => [...prev, newKey]);

      const ratePerSec = calculateRewardPerSecond(stakeAmount);
      appendLog(
        'success',
        `Beli Access Key #${slotNumber}/${MAX_ACCESS_KEYS} berhasil · code=${newKey.code} · stake=${stakeAmount.toFixed(2)} BossX · fee=1.00 BossX · rate=+${ratePerSec.toFixed(8)} BossX/dtk`
      );
      showToast(
        `Access Key #${slotNumber} (${newKey.stakeAmount.toFixed(2)} BossX) berhasil dibeli.`
      );
      return {
        ok: true,
        message: `Access Key #${slotNumber}/${MAX_ACCESS_KEYS} berhasil dibuat dengan stake ${stakeAmount.toFixed(2)} BossX (fee 1.00 BossX).`,
        keyItem: newKey,
      };
    },
    [appendLog, showToast]
  );

  const handleRedeemKey = useCallback(
    (rawCode: string): {ok: boolean; message: string} => {
      const cleaned = rawCode.trim().toUpperCase();
      if (cleaned.length < 6) {
        appendLog(
          'error',
          'Redeem ditolak · format kode Access Key tidak valid.'
        );
        return {
          ok: false,
          message: 'Masukkan kode Access Key 25 karakter yang valid.',
        };
      }

      const redeemedCount = accessKeysRef.current.filter(
        (item) => item.status === 'redeemed'
      ).length;
      if (redeemedCount >= MAX_ACCESS_KEYS) {
        appendLog(
          'error',
          `Redeem ditolak · batas maksimal ${MAX_ACCESS_KEYS} Access Key terpasang sudah tercapai.`
        );
        return {
          ok: false,
          message: `Akun ini sudah memiliki ${MAX_ACCESS_KEYS} Access Key terpasang (batas maksimal 5 key).`,
        };
      }

      const existingKey = accessKeysRef.current.find(
        (item) => item.code === cleaned
      );

      if (!existingKey) {
        appendLog(
          'error',
          `Redeem ditolak · kode ${cleaned} tidak ditemukan. Beli dulu di menu Access Key.`
        );
        return {
          ok: false,
          message:
            'Kode Access Key tidak ditemukan. Beli terlebih dahulu di menu Access Key.',
        };
      }

      if (existingKey.status === 'redeemed') {
        appendLog(
          'error',
          `Redeem ditolak · Access Key ${cleaned} sudah pernah digunakan (hangus).`
        );
        showToast('Access Key ini sudah pernah digunakan.');
        return {
          ok: false,
          message: 'Access Key ini sudah pernah digunakan dan telah hangus.',
        };
      }

      const now = new Date();
      const nowMs = now.getTime();
      const nowText = formatLogTimestamp(now);
      const prev = nodeStateRef.current;
      const prevKeys = accessKeysRef.current;

      // If node is currently running, advance rewards accrued under the previous key set up to nowMs (or 06:00:00 if crossed)
      let workingState = prev;
      let workingKeys = prevKeys;
      let shouldAutoJoinRunning = false;

      if (prev.isRunning) {
        const fromMs = prev.lastTickAt ?? nowMs;
        const sixAmBoundary = findFirstSixAmAfter(fromMs, nowMs);
        if (sixAmBoundary !== null) {
          const accrued = advanceMultiKeyRewardSeconds({
            prev,
            keys: prevKeys,
            fromMs,
            toMs: sixAmBoundary,
          });
          workingKeys = flushKeysSessionToPending(accrued.updatedKeys);
          if (accrued.keyBreakdowns.length > 0) {
            appendAutoClaimLogs(accrued.keyBreakdowns);
          }
          appendLog(
            'warning',
            `Auto-stop harian pukul 06:00:00 tercapai · validasi berhenti otomatis · ${accrued.sessionReward.toFixed(8)} BossX dipindah ke Reward Validasi · Masa Berlaku Validasi tetap berjalan mundur`,
            new Date(sixAmBoundary)
          );
          workingState = {
            ...prev,
            isRunning: false,
            sessionReward: 0,
            pendingReward: Number(
              (accrued.pendingReward + accrued.sessionReward).toFixed(10)
            ),
            autoClaimSeconds: 60,
            autoClaimCount: prev.autoClaimCount + accrued.autoClaimedCycles,
            totalAutoClaimed: Number(
              (
                prev.totalAutoClaimed +
                accrued.autoClaimedTotal +
                accrued.expiredFlushedTotal +
                accrued.sessionReward
              ).toFixed(10)
            ),
            lastTickAt: sixAmBoundary,
            lastStoppedAtMs: sixAmBoundary,
          };
          shouldAutoJoinRunning = false;
        } else {
          const accrued = advanceMultiKeyRewardSeconds({
            prev,
            keys: prevKeys,
            fromMs,
            toMs: nowMs,
          });
          workingKeys = accrued.updatedKeys;
          if (accrued.keyBreakdowns.length > 0) {
            appendAutoClaimLogs(accrued.keyBreakdowns);
          }
          workingState = {
            ...prev,
            sessionReward: accrued.sessionReward,
            pendingReward: accrued.pendingReward,
            autoClaimSeconds: accrued.autoClaimSeconds,
            autoClaimCount: prev.autoClaimCount + accrued.autoClaimedCycles,
            totalAutoClaimed: Number(
              (
                prev.totalAutoClaimed +
                accrued.autoClaimedTotal +
                accrued.expiredFlushedTotal
              ).toFixed(10)
            ),
            lastTickAt: nowMs,
          };
          shouldAutoJoinRunning = true;
        }
      }

      const syncedAutoClaimSeconds = shouldAutoJoinRunning
        ? Math.min(60, Math.max(1, Math.floor(workingState.autoClaimSeconds || 60)))
        : 60;

      const nextKeys = refreshAccessKeysRemaining(
        workingKeys.map((item) => {
          if (item.id === existingKey.id) {
            return {
              ...item,
              status: 'redeemed' as const,
              redeemedAt: nowText,
              contractStartedAt: shouldAutoJoinRunning ? nowMs : null,
              remainingSeconds: CONTRACT_DURATION_SECONDS,
              hasStarted: shouldAutoJoinRunning,
              autoClaimSeconds: syncedAutoClaimSeconds,
              autoClaimCount: 0,
              totalAutoClaimed: 0,
              sessionReward: 0,
            };
          }
          if (
            shouldAutoJoinRunning &&
            item.status === 'redeemed' &&
            item.hasStarted &&
            (item.remainingSeconds ?? CONTRACT_DURATION_SECONDS) > 0
          ) {
            return {
              ...item,
              autoClaimSeconds: syncedAutoClaimSeconds,
            };
          }
          return item;
        }),
        nowMs
      );

      const nextSummary = summarizeAccessKeys(nextKeys, nowMs);
      setAccessKeys(nextKeys);
      setNodeState({
        ...workingState,
        activeKeyCode: cleaned,
        activeStakeAmount: nextSummary.totalActiveStake,
        isRunning: shouldAutoJoinRunning,
        hasStarted: nextSummary.anyHasStarted || workingState.hasStarted,
        contractStartedAt: nextSummary.earliestStartedAt ?? workingState.contractStartedAt,
        remainingSeconds: nextSummary.maxRemainingSeconds,
      });

      const keySlotNumber = nextSummary.redeemedKeys.length;
      if (shouldAutoJoinRunning) {
        appendLog(
          'success',
          `Redeem Access Key #${keySlotNumber}/${MAX_ACCESS_KEYS} (${cleaned}) berhasil · stake=${existingKey.stakeAmount.toFixed(2)} BossX · otomatis bergabung ke validasi berjalan (sinkron auto-claim ${syncedAutoClaimSeconds}s) · total stake aktif=${nextSummary.totalActiveStake.toFixed(2)} BossX · rate=${nextSummary.totalRewardPerSecond.toFixed(8)} BossX/dtk`
        );
        showToast(
          `Redeem Access Key #${keySlotNumber} berhasil dan langsung berjalan!`
        );
        return {
          ok: true,
          message: `Redeem berhasil (#${keySlotNumber}/${MAX_ACCESS_KEYS}). Slot baru otomatis bergabung ke validasi aktif.`,
        };
      }

      appendLog(
        'success',
        `Redeem Access Key #${keySlotNumber}/${MAX_ACCESS_KEYS} (${cleaned}) berhasil · stake=${existingKey.stakeAmount.toFixed(2)} BossX · kontrak 40.000.000 detik siap · klik Power ON`
      );
      showToast('Redeem berhasil! Klik tombol Power ON untuk memulai seluruh slot aktif.');
      return {
        ok: true,
        message: `Redeem berhasil (#${keySlotNumber}/${MAX_ACCESS_KEYS}). Klik tombol Power ON pada dial untuk menjalankan semua slot aktif.`,
      };
    },
    [appendLog, appendAutoClaimLogs, showToast]
  );

  const handleToggleRunning = useCallback(() => {
    const prev = nodeStateRef.current;
    const now = new Date();
    const nowMs = now.getTime();
    const refreshedKeys = refreshAccessKeysRemaining(accessKeysRef.current, nowMs);
    const summary = summarizeAccessKeys(refreshedKeys, nowMs);

    if (summary.redeemedKeys.length === 0 && !prev.activeKeyCode) {
      appendLog(
        'warning',
        'Power ON ditunda · belum ada Access Key yang di-redeem pada akun ini.'
      );
      showToast(
        'Redeem Access Key terlebih dahulu sebelum menyalakan Power.'
      );
      return;
    }

    if (prev.isRunning) {
      showToast(
        'Validasi sedang berjalan dan tidak dapat dimatikan manual (Auto-stop pukul 06:00:00).'
      );
      return;
    }

    if (
      now.getHours() === 6 &&
      now.getMinutes() === 0 &&
      now.getSeconds() === 0
    ) {
      appendLog(
        'warning',
        'Power ON ditunda 1 detik · proses auto-stop 06:00:00 sedang berlangsung (aktifkan mulai 06:00:01).'
      );
      showToast(
        'Auto-stop pukul 06:00:00 sedang berlangsung. Aktifkan lagi pukul 06:00:01.'
      );
      return;
    }

    const activeSlotCount = summary.activeKeys.length;
    const hasLegacyRemaining =
      summary.redeemedKeys.length === 0 && prev.remainingSeconds > 0;

    if (activeSlotCount === 0 && !hasLegacyRemaining) {
      appendLog(
        'error',
        'Worker start aborted · seluruh masa kontrak Access Key (40.000.000 detik) telah habis.'
      );
      showToast('Seluruh durasi kontrak Access Key sudah habis.');
      return;
    }

    // Start fresh 40,000,000s countdown on any newly-redeemed slot whose contract hasn't started yet
    let newlyStartedCount = 0;
    const startedKeys = refreshedKeys.map((key) => {
      if (key.status !== 'redeemed') return key;
      const rem = key.remainingSeconds ?? CONTRACT_DURATION_SECONDS;
      if (rem <= 0) return key;
      if (!key.hasStarted || !key.contractStartedAt) {
        newlyStartedCount += 1;
        return {
          ...key,
          hasStarted: true,
          contractStartedAt: nowMs,
          remainingSeconds: CONTRACT_DURATION_SECONDS,
          autoClaimSeconds: 60,
          autoClaimCount: 0,
          totalAutoClaimed: 0,
          sessionReward: 0,
        };
      }
      return {
        ...key,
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
            ? key.totalAutoClaimed
            : 0,
        sessionReward:
          typeof key.sessionReward === 'number' && key.sessionReward >= 0
            ? key.sessionReward
            : 0,
      };
    });

    const startedSummary = summarizeAccessKeys(startedKeys, nowMs);
    const currentRemaining =
      startedSummary.redeemedKeys.length > 0
        ? startedSummary.maxRemainingSeconds
        : prev.remainingSeconds;
    const totalActiveStake =
      startedSummary.redeemedKeys.length > 0
        ? startedSummary.totalActiveStake
        : prev.activeStakeAmount;
    const rewardRate =
      startedSummary.redeemedKeys.length > 0
        ? startedSummary.totalRewardPerSecond
        : calculateRewardPerSecond(prev.activeStakeAmount);

    const isFirstStart = !prev.hasStarted && !summary.anyHasStarted;

    let delaySeconds = 0;
    if (!isFirstStart && prev.lastStoppedAtMs !== null) {
      if (nowMs > prev.lastStoppedAtMs + 1000) {
        delaySeconds = Math.max(
          0,
          Math.floor((nowMs - prev.lastStoppedAtMs) / 1000)
        );
      }
    }
    const estimatedMissedReward = delaySeconds * rewardRate;
    const activationRecord: DailyActivationRecord = {
      id: `${nowMs}-${getRandomHex(6)}`,
      dateKey: formatDateKey(now),
      activatedAtMs: nowMs,
      activatedAtText: formatLogTimestamp(now),
      isFirstEver: isFirstStart,
      delaySeconds,
      estimatedMissedReward,
    };

    setAccessKeys(startedKeys);
    setNodeState((curr) => ({
      ...curr,
      activeKeyCode: startedSummary.latestRedeemedCode ?? curr.activeKeyCode,
      activeStakeAmount: totalActiveStake,
      isRunning: true,
      hasStarted: true,
      contractStartedAt:
        startedSummary.earliestStartedAt ?? curr.contractStartedAt ?? nowMs,
      remainingSeconds: currentRemaining,
      lastTickAt: nowMs,
      lastStoppedAtMs: null,
      dailyActivations: [...curr.dailyActivations, activationRecord].slice(-90),
    }));

    const slotLabel = `${startedSummary.activeKeys.length || 1} slot aktif`;

    if (isFirstStart) {
      appendLog(
        'info',
        `Power ON pertama kali · ${slotLabel} · total stake=${totalActiveStake.toFixed(2)} BossX · kontrak 40.000.000 detik mulai berjalan mundur · rate=${rewardRate.toFixed(8)} BossX/dtk`
      );
    } else {
      const delayInfo =
        delaySeconds > 0
          ? ` · terlambat ${formatDelayDuration(delaySeconds)}`
          : ' · tepat waktu';
      const newSlotNote =
        newlyStartedCount > 0 ? ` · +${newlyStartedCount} slot baru dimulai` : '';
      appendLog(
        'info',
        `Power ON · aktivasi ulang validasi (${slotLabel}${newSlotNote})${delayInfo} · total stake=${totalActiveStake.toFixed(2)} BossX · rate=${rewardRate.toFixed(8)} BossX/dtk`
      );
    }
    appendLog(
      'info',
      `Stratum connected stratum+tcp://node.bossx.io:3333 · worker=001x.validator authorized · diff=1024 · job=${getRandomHex(8)}`
    );

    showToast(
      `Validasi BossX (${slotLabel}) dimulai (berhenti otomatis pukul 06:00:00).`
    );
  }, [appendLog, showToast]);

  const handleClaimToWallet = useCallback(() => {
    const prev = nodeStateRef.current;
    if (prev.pendingReward <= 0) {
      appendLog(
        'warning',
        'Claim dibatalkan · saldo Reward Validasi masih 0.00000000 BossX.'
      );
      showToast('Belum ada reward validasi untuk diklaim.');
      return;
    }
    const now = new Date();
    const claimedAmount = prev.pendingReward;
    const claimEntry: ClaimRecord = {
      id: `${now.getTime()}-${getRandomHex(6)}`,
      amount: claimedAmount,
      claimedAtMs: now.getTime(),
      claimedAtText: formatLogTimestamp(now),
    };

    setNodeState((curr) => ({
      ...curr,
      bossxBalance: Number((curr.bossxBalance + claimedAmount).toFixed(8)),
      pendingReward: 0,
      claimHistory: [...curr.claimHistory, claimEntry].slice(-100),
    }));
    appendLog(
      'success',
      `Claim to Wallet tx=${getRandomHex(12)} · +${claimedAmount.toFixed(8)} BossX masuk ke My Wallet Balance`
    );
    showToast(`${claimedAmount.toFixed(8)} BossX berhasil diklaim ke wallet.`);
  }, [appendLog, showToast]);

  const handleWithdraw = useCallback(
    (params: {
      asset: DepositAsset;
      network: 'TRC20' | 'BEP20';
      destinationAddress: string;
      amount: number;
    }): {ok: boolean; message: string; record?: WithdrawalRecord} => {
      const {asset, network, destinationAddress, amount} = params;
      const trimmedAddress = destinationAddress.trim();

      const validNetwork =
        asset === 'BOSSX'
          ? network === 'TRC20'
          : network === 'TRC20' || network === 'BEP20';
      if (!validNetwork) {
        return {
          ok: false,
          message: `Jaringan ${network} tidak didukung untuk aset ${asset}.`,
        };
      }

      const isAddressValid =
        network === 'TRC20'
          ? /^T[1-9A-HJ-NP-Za-km-z]{25,41}$/.test(trimmedAddress)
          : /^0x[a-fA-F0-9]{40}$/.test(trimmedAddress);
      if (!isAddressValid) {
        return {
          ok: false,
          message:
            network === 'TRC20'
              ? 'Alamat tujuan TRON (TRC20) tidak valid. Pastikan diawali huruf T.'
              : 'Alamat tujuan BNB Smart Chain (BEP20) tidak valid. Pastikan diawali 0x.',
        };
      }

      const fee = asset === 'BOSSX' ? 0.5 : network === 'TRC20' ? 1 : 0.5;
      const minWithdraw = asset === 'BOSSX' ? 1 : 10;

      if (!Number.isFinite(amount) || amount < minWithdraw) {
        return {
          ok: false,
          message: `Minimal penarikan adalah ${minWithdraw} ${asset}.`,
        };
      }

      if (amount <= fee) {
        return {
          ok: false,
          message: `Nominal penarikan harus lebih besar dari biaya jaringan (${fee} ${asset}).`,
        };
      }

      const prev = nodeStateRef.current;
      const availableBalance =
        asset === 'BOSSX' ? prev.bossxBalance : prev.usdtBalance;
      if (amount > availableBalance) {
        appendLog(
          'error',
          `Withdrawal ${asset} (${network}) ditolak · saldo ${asset} tidak mencukupi.`
        );
        return {
          ok: false,
          message: `Saldo ${asset} tidak mencukupi untuk penarikan ini.`,
        };
      }

      const now = new Date();
      const netAmount = Math.max(0, amount - fee);
      const record: WithdrawalRecord = {
        id: `${now.getTime()}-${getRandomHex(6)}`,
        asset,
        network,
        destinationAddress: trimmedAddress,
        amount,
        fee,
        netAmount,
        txHash: `0x${getRandomHex(16)}`,
        createdAtMs: now.getTime(),
        createdAtText: formatLogTimestamp(now),
        status: 'completed',
      };

      setNodeState((curr) => ({
        ...curr,
        bossxBalance:
          asset === 'BOSSX'
            ? Math.max(0, curr.bossxBalance - amount)
            : curr.bossxBalance,
        usdtBalance:
          asset === 'USDT'
            ? Math.max(0, curr.usdtBalance - amount)
            : curr.usdtBalance,
        withdrawalHistory: [...curr.withdrawalHistory, record].slice(-100),
      }));

      const formattedAmount =
        asset === 'BOSSX' ? amount.toFixed(8) : amount.toFixed(2);
      const formattedNet =
        asset === 'BOSSX' ? netAmount.toFixed(8) : netAmount.toFixed(2);

      appendLog(
        'success',
        `Withdrawal ${formattedAmount} ${asset} (${network}) ke ${trimmedAddress} berhasil · bersih=${formattedNet} ${asset} · tx=${record.txHash}`
      );
      showToast(`Withdrawal ${formattedAmount} ${asset} berhasil dikirim.`);

      return {
        ok: true,
        message: `Penarikan ${formattedAmount} ${asset} (${network}) berhasil dikirim. Estimasi diterima ${formattedNet} ${asset}.`,
        record,
      };
    },
    [appendLog, showToast]
  );

  const handleExecuteMarketTrade = useCallback(
    (params: {
      pair: InternalMarketPair;
      side: MarketOrderSide;
      orderType: MarketOrderType;
      price: number;
      amount: number;
    }): {ok: boolean; message: string; order?: MarketOrderRecord} => {
      const {pair, side, orderType, price, amount} = params;
      if (!Number.isFinite(price) || price <= 0) {
        return {ok: false, message: 'Harga eksekusi harus lebih besar dari 0.'};
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return {ok: false, message: 'Jumlah order harus lebih besar dari 0.'};
      }

      const feeRate = 0.001; // 0.10%
      const totalUsdt = Number((amount * price).toFixed(8));
      if (!Number.isFinite(totalUsdt) || totalUsdt <= 0) {
        return {ok: false, message: 'Total nilai transaksi tidak valid.'};
      }

      const current = nodeStateRef.current;
      const baseAsset = pair === 'BOSSX/USDT' ? 'BOSSX' : 'BTC';
      const now = new Date();
      const nowMs = now.getTime();

      if (side === 'buy') {
        if (current.usdtBalance + 1e-10 < totalUsdt) {
          return {
            ok: false,
            message: `Saldo USDT tidak mencukupi. Dibutuhkan ${totalUsdt.toFixed(4)} USDT.`,
          };
        }
        const feeBase = Number((amount * feeRate).toFixed(8));
        const netBase = Number(Math.max(0, amount - feeBase).toFixed(8));
        const orderRecord: MarketOrderRecord = {
          id: `mkt-${nowMs}-${getRandomHex(6)}`,
          pair,
          side,
          orderType,
          price,
          amount,
          totalUsdt,
          fee: feeBase,
          feeAsset: baseAsset,
          createdAtMs: nowMs,
          createdAtText: formatLogTimestamp(now),
          status: 'filled',
        };

        setNodeState((prev) => ({
          ...prev,
          usdtBalance: Number(
            Math.max(0, prev.usdtBalance - totalUsdt).toFixed(8)
          ),
          bossxBalance:
            pair === 'BOSSX/USDT'
              ? Number((prev.bossxBalance + netBase).toFixed(8))
              : prev.bossxBalance,
          btcBalance:
            pair === 'BTC/USDT'
              ? Number((prev.btcBalance + netBase).toFixed(8))
              : prev.btcBalance,
          marketHistory: [orderRecord, ...prev.marketHistory].slice(0, 100),
        }));

        const decimals = baseAsset === 'BTC' ? 7 : 4;
        const msg = `Beli ${netBase.toFixed(decimals)} ${baseAsset} (${pair}) @ $${price.toLocaleString('en-US', {maximumFractionDigits: 4})} sukses · ${totalUsdt.toFixed(4)} USDT terpakai.`;
        appendLog('success', `Internal Market: ${msg}`, now);
        showToast(msg);
        return {ok: true, message: msg, order: orderRecord};
      }

      const availableBase =
        pair === 'BOSSX/USDT' ? current.bossxBalance : current.btcBalance;
      if (availableBase + 1e-10 < amount) {
        return {
          ok: false,
          message: `Saldo ${baseAsset} tidak mencukupi. Tersedia ${availableBase.toFixed(baseAsset === 'BTC' ? 7 : 4)} ${baseAsset}.`,
        };
      }

      const feeUsdt = Number((totalUsdt * feeRate).toFixed(8));
      const netUsdt = Number(Math.max(0, totalUsdt - feeUsdt).toFixed(8));
      const orderRecord: MarketOrderRecord = {
        id: `mkt-${nowMs}-${getRandomHex(6)}`,
        pair,
        side,
        orderType,
        price,
        amount,
        totalUsdt,
        fee: feeUsdt,
        feeAsset: 'USDT',
        createdAtMs: nowMs,
        createdAtText: formatLogTimestamp(now),
        status: 'filled',
      };

      setNodeState((prev) => ({
        ...prev,
        usdtBalance: Number((prev.usdtBalance + netUsdt).toFixed(8)),
        bossxBalance:
          pair === 'BOSSX/USDT'
            ? Number(Math.max(0, prev.bossxBalance - amount).toFixed(8))
            : prev.bossxBalance,
        btcBalance:
          pair === 'BTC/USDT'
            ? Number(Math.max(0, prev.btcBalance - amount).toFixed(8))
            : prev.btcBalance,
        marketHistory: [orderRecord, ...prev.marketHistory].slice(0, 100),
      }));

      const decimals = baseAsset === 'BTC' ? 7 : 4;
      const msg = `Jual ${amount.toFixed(decimals)} ${baseAsset} (${pair}) @ $${price.toLocaleString('en-US', {maximumFractionDigits: 4})} sukses · +${netUsdt.toFixed(4)} USDT masuk ke saldo.`;
      appendLog('success', `Internal Market: ${msg}`, now);
      showToast(msg);
      return {ok: true, message: msg, order: orderRecord};
    },
    [appendLog, showToast]
  );

  const handleResetState = useCallback(() => {
    setNodeState(DEFAULT_NODE_STATE);
    setAccessKeys([]);
    tickCountRef.current = 0;
    shareCountRef.current = 1;
    appendLog(
      'info',
      'State berhasil direset untuk testing · saldo virtual 1000 BossX.'
    );
    showToast('State master access berhasil direset.');
  }, [appendLog, showToast]);

  const handleClearLogs = useCallback(() => {
    setLogs([]);
    showToast('Log engine dibersihkan.');
  }, [showToast]);

  const activeKeySummary = summarizeAccessKeys(accessKeys);
  const activeRewardPerSecond =
    activeKeySummary.redeemedKeys.length > 0
      ? activeKeySummary.totalRewardPerSecond
      : calculateRewardPerSecond(nodeState.activeStakeAmount);

  const hasProactiveAlert =
    !nodeState.isRunning &&
    nodeState.hasStarted &&
    nodeState.remainingSeconds > 0 &&
    nodeState.lastStoppedAtMs !== null;

  return {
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
    activeRewardPerSecond,
    hasProactiveAlert,
    handleGenerateKey,
    handleRedeemKey,
    handleToggleRunning,
    handleClaimToWallet,
    handleWithdraw,
    handleExecuteMarketTrade,
    handleResetState,
    handleClearLogs,
  };
}
