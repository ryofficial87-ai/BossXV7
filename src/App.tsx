import {Suspense, lazy, useCallback, useEffect, useMemo, useState} from 'react';
import {AuthView} from './components/AuthView';
import {BossXLogo} from './components/BossXLogo';
import {BossXAgentPanel} from './components/BossXAgentWidget';
import {DashboardView} from './components/DashboardView';
import {Header} from './components/Header';
import {MobileBottomNav} from './components/MobileBottomNav';
import type {NotificationBellItem} from './components/NotificationBell';
import {RegistrationActivationView} from './components/RegistrationActivationView';
import {Sidebar} from './components/Sidebar';
import {useFirestoreSession} from './hooks/useFirestoreSession';
import {useMasternodeEngine} from './hooks/useMasternodeEngine';
import {useSquareNewsFeed} from './hooks/useSquareNewsFeed';
import type {UserProfile} from './types/auth';
import type {AgentTelemetryPayload} from './types/masternode';
import {NAV_MENUS, type NavMenuId} from './types/navigation';
import {
  STORAGE_KEYS,
  buildAgentTelemetry,
  buildFallbackProfile,
  getInitialMenu,
  safeGetStorageItem,
  safeSetStorageItem,
} from './utils/masternodeEngine';
import {buildAppNotifications} from './utils/notifStorage';

const AccessKeyView = lazy(() =>
  import('./components/AccessKeyView').then((m) => ({default: m.AccessKeyView}))
);
const DepositView = lazy(() =>
  import('./components/DepositView').then((m) => ({default: m.DepositView}))
);
const WithdrawalView = lazy(() =>
  import('./components/WithdrawalView').then((m) => ({default: m.WithdrawalView}))
);
const PeerToPeerView = lazy(() =>
  import('./components/PeerToPeerView').then((m) => ({default: m.PeerToPeerView}))
);
const InternalMarketView = lazy(() =>
  import('./components/InternalMarketView').then((m) => ({
    default: m.InternalMarketView,
  }))
);
const BossXSquareView = lazy(() =>
  import('./components/BossXSquareView').then((m) => ({
    default: m.BossXSquareView,
  }))
);
const ChatRoomView = lazy(() =>
  import('./components/ChatRoomView').then((m) => ({
    default: m.ChatRoomView,
  }))
);
const ReferralView = lazy(() =>
  import('./components/ReferralView').then((m) => ({default: m.ReferralView}))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({default: m.SettingsView}))
);

function PageLoadingFallback() {
  return (
    <div className="flex min-h-[280px] w-full items-center justify-center rounded-2xl border border-slate-200/70 bg-white/60 dark:border-white/[0.06] dark:bg-[#0D131F]/60">
      <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#C9A24D] border-t-transparent dark:border-[#E8C76A]" />
        <span>Memuat halaman...</span>
      </div>
    </div>
  );
}

export default function App() {
  const [activeMenu, setActiveMenu] = useState<NavMenuId>(getInitialMenu);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [loadingTakesLong, setLoadingTakesLong] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const {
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
  } = useMasternodeEngine({showToast});

  const {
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
  } = useFirestoreSession({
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
  });

  if (fatalError) {
    throw fatalError;
  }

  const {
    squareFeedItems,
    feedUpdatedAtMs,
    feedLoading,
    feedRefreshing,
    feedError,
    refreshSquareFeed,
    notifPrefs,
    updateNotifPrefs,
  } = useSquareNewsFeed({
    currentUid: currentUser?.uid ?? null,
    cloudDataLoaded: cloudDataLoaded && !pendingRegistration,
    showToast,
  });

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    safeSetStorageItem(STORAGE_KEYS.activeMenu, activeMenu);
  }, [activeMenu]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen]);

  const effectiveProfile: UserProfile | null = useMemo(() => {
    if (!currentUser) return null;
    return (
      userProfile ??
      buildFallbackProfile(currentUser, authIntentRef.current, theme)
    );
  }, [authIntentRef, currentUser, theme, userProfile]);

  // Only recompute full telemetry on 1s ticks while BossX Agent panel is open;
  // when closed, update on structural / alert-state changes so proactive alerts still fire cleanly.
  const liveTelemetryTrigger = agentOpen ? nodeState : null;
  const agentTelemetry: AgentTelemetryPayload = useMemo(
    () =>
      buildAgentTelemetry({
        nodeState: nodeStateRef.current,
        accessKeys,
        activeRewardPerSecond,
        profile: effectiveProfile,
      }),
    [
      agentOpen,
      liveTelemetryTrigger,
      nodeStateRef,
      accessKeys,
      activeRewardPerSecond,
      effectiveProfile,
      nodeState.isRunning,
      nodeState.hasStarted,
      nodeState.lastStoppedAtMs,
      nodeState.activeKeyCode,
      nodeState.bossxBalance,
      nodeState.usdtBalance,
      nodeState.pendingReward,
      nodeState.claimHistory,
      nodeState.dailyActivations,
      nodeState.autoClaimCount,
      nodeState.totalAutoClaimed,
      nodeState.contractStartedAt,
    ]
  );

  const notifications = useMemo<NotificationBellItem[]>(
    () =>
      buildAppNotifications({
        currentUid: currentUser?.uid ?? null,
        hasProactiveAlert,
        nodeState: {
          lastStoppedAtMs: nodeState.lastStoppedAtMs,
          claimHistory: nodeState.claimHistory,
          isRunning: nodeState.isRunning,
          pendingReward: nodeState.pendingReward,
          depositHistory: nodeState.depositHistory,
          withdrawalHistory: nodeState.withdrawalHistory,
          marketHistory: nodeState.marketHistory,
        },
        accessKeys,
        squareFeedItems,
        squarePosts,
        p2pTransfers,
        invitedReferrals,
        referralBonuses,
        notifPrefs,
      }),
    [
      accessKeys,
      currentUser?.uid,
      hasProactiveAlert,
      invitedReferrals,
      referralBonuses,
      nodeState.claimHistory,
      nodeState.depositHistory,
      nodeState.isRunning,
      nodeState.lastStoppedAtMs,
      nodeState.marketHistory,
      nodeState.pendingReward,
      nodeState.withdrawalHistory,
      notifPrefs,
      p2pTransfers,
      squareFeedItems,
      squarePosts,
    ]
  );

  const unreadNotificationCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications]
  );

  const unreadNewsCount = useMemo(
    () =>
      notifications.filter(
        (item) =>
          !item.isRead &&
          (item.category === 'square_news' || item.category === 'square_post')
      ).length,
    [notifications]
  );

  const [lastSeenChatMs, setLastSeenChatMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!currentUser) return;
    const storageKey = `bossx_chat_last_seen_${currentUser.uid}`;
    const stored = safeGetStorageItem(storageKey);
    const parsed = stored ? Number(stored) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      setLastSeenChatMs(parsed);
    } else {
      const now = Date.now();
      setLastSeenChatMs(now);
      safeSetStorageItem(storageKey, String(now));
    }
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || activeMenu !== 'chatroom') return;
    const latestMsgMs =
      chatMessages.length > 0
        ? chatMessages[chatMessages.length - 1].createdAtMs
        : Date.now();
    const seenAt = Math.max(Date.now(), latestMsgMs);
    setLastSeenChatMs(seenAt);
    safeSetStorageItem(`bossx_chat_last_seen_${currentUser.uid}`, String(seenAt));
  }, [activeMenu, chatMessages, currentUser]);

  const unreadChatCount = useMemo(() => {
    if (!currentUser || activeMenu === 'chatroom') return 0;
    return chatMessages.filter(
      (item) =>
        item.authorUid !== currentUser.uid && item.createdAtMs > lastSeenChatMs
    ).length;
  }, [activeMenu, chatMessages, currentUser, lastSeenChatMs]);

  const handleMarkNotificationRead = useCallback(
    (id: string) => {
      updateNotifPrefs((prev) => {
        if (prev.readIds.includes(id)) return prev;
        return {
          ...prev,
          readIds: [...prev.readIds, id].slice(-350),
        };
      });
    },
    [updateNotifPrefs]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    const allIds = notifications.map((item) => item.id);
    if (allIds.length === 0) return;
    updateNotifPrefs((prev) => ({
      ...prev,
      readIds: Array.from(new Set([...prev.readIds, ...allIds])).slice(-350),
    }));
  }, [notifications, updateNotifPrefs]);

  const handleClearNotifications = useCallback(() => {
    const nowMs = Date.now();
    const visibleIds = notifications.map((item) => item.id);
    updateNotifPrefs((prev) => ({
      ...prev,
      clearedBeforeMs: nowMs,
      discoveredNewsAt: {},
      readIds: Array.from(new Set([...prev.readIds, ...visibleIds])).slice(-350),
    }));
    showToast('Daftar notifikasi dibersihkan.');
  }, [notifications, showToast, updateNotifPrefs]);

  const handleToggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, []);

  const handleOpenMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(true);
  }, []);

  const handleCloseMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  const handleToggleAgent = useCallback(() => {
    setAgentOpen((prev) => !prev);
  }, []);

  const handleCloseAgent = useCallback(() => {
    setAgentOpen(false);
  }, []);

  const handleToggleTheme = useCallback(() => {
    handleSetTheme(theme === 'dark' ? 'light' : 'dark');
  }, [handleSetTheme, theme]);

  const handleHeaderSignOut = useCallback(() => {
    void handleSignOut();
  }, [handleSignOut]);

  const handleGoToDashboard = useCallback(() => setActiveMenu('dashboard'), []);
  const handleGoToAccessKey = useCallback(() => setActiveMenu('accesskey'), []);
  const handleGoToDeposit = useCallback(() => setActiveMenu('deposit'), []);
  const handleGoToMarket = useCallback(() => setActiveMenu('market'), []);

  const handleRefreshSquareFeed = useCallback(
    (force = true) => refreshSquareFeed(force, true),
    [refreshSquareFeed]
  );

  const isSessionLoading = !authReady || (Boolean(currentUser) && !cloudDataLoaded);

  useEffect(() => {
    if (!isSessionLoading) {
      setLoadingTakesLong(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadingTakesLong(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [isSessionLoading]);

  if (isSessionLoading) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-4 bg-[#F4F5F7] px-4 text-slate-900 dark:bg-[#07090E] dark:text-[#F3F4F6]">
        <BossXLogo />
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#C9A24D] border-t-transparent dark:border-[#E8C76A]" />
          <span>Menyiapkan sesi validator BossX...</span>
        </div>
        {loadingTakesLong && (
          <div className="mt-2 flex flex-col items-center gap-2.5 text-center">
            <p className="max-w-xs text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Koneksi cloud membutuhkan waktu lebih lama dari biasanya. Anda
              dapat memuat ulang halaman atau masuk kembali.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-[#C9A24D]/45 bg-[#C9A24D]/12 px-3.5 py-2 text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/40 dark:bg-[#E2BC5E]/12 dark:text-[#F3D78B]"
              >
                Muat Ulang
              </button>
              {currentUser && (
                <button
                  type="button"
                  onClick={handleHeaderSignOut}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/[0.12] dark:bg-[#0D1322] dark:text-slate-200"
                >
                  Keluar Akun
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!currentUser || !effectiveProfile) {
    return (
      <AuthView
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAuthIntent={(intent) => {
          authIntentRef.current = intent;
        }}
      />
    );
  }

  if (pendingRegistration) {
    return (
      <RegistrationActivationView
        theme={theme}
        onToggleTheme={handleToggleTheme}
        email={pendingRegistration.email}
        photoURL={pendingRegistration.photoURL}
        authProvider={pendingRegistration.authProvider}
        initialDisplayName={pendingRegistration.displayName}
        initialReferralCode={pendingRegistration.initialReferralCode}
        reason={pendingRegistration.reason}
        initialError={pendingRegistration.initialError}
        onCompleteRegistration={handleCompleteRegistration}
        onCancelAndSignOut={handleHeaderSignOut}
      />
    );
  }

  const activeMenuLabel =
    NAV_MENUS.find((item) => item.id === activeMenu)?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-dvh w-full bg-[#F4F5F7] text-slate-900 dark:bg-[#07090E] dark:text-[#F3F4F6]">
      <Sidebar
        activeMenu={activeMenu}
        onSelectMenu={setActiveMenu}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={handleCloseMobileSidebar}
        agentOpen={agentOpen}
        onToggleAgent={handleToggleAgent}
        hasProactiveAlert={hasProactiveAlert}
        unreadNewsCount={unreadNewsCount}
        unreadChatCount={unreadChatCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={handleToggleSidebarCollapse}
          onOpenMobileSidebar={handleOpenMobileSidebar}
          activeMenuLabel={activeMenuLabel}
          displayName={effectiveProfile.displayName}
          validatorUid={effectiveProfile.validatorUid}
          photoURL={effectiveProfile.photoURL}
          onSignOut={handleHeaderSignOut}
          notifications={notifications}
          unreadNotificationCount={unreadNotificationCount}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearNotifications={handleClearNotifications}
          onNavigate={setActiveMenu}
        />

        <main className="flex-1 p-3.5 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:p-6 sm:pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-6 lg:p-8">
          {activeMenu === 'dashboard' ? (
            <DashboardView
              accessKeys={accessKeys}
              activeKeyCode={nodeState.activeKeyCode}
              activeStakeAmount={nodeState.activeStakeAmount}
              rewardPerSecond={activeRewardPerSecond}
              isRunning={nodeState.isRunning}
              hasStarted={nodeState.hasStarted}
              remainingSeconds={nodeState.remainingSeconds}
              sessionReward={nodeState.sessionReward}
              pendingReward={nodeState.pendingReward}
              autoClaimSeconds={nodeState.autoClaimSeconds}
              usdtBalance={nodeState.usdtBalance}
              bossxBalance={nodeState.bossxBalance}
              logs={logs}
              onRedeemKey={handleRedeemKey}
              onToggleRunning={handleToggleRunning}
              onClaimToWallet={handleClaimToWallet}
              onResetState={handleResetState}
              onClearLogs={handleClearLogs}
              onNavigate={setActiveMenu}
            />
          ) : (
            <Suspense fallback={<PageLoadingFallback />}>
              {activeMenu === 'accesskey' ? (
                <AccessKeyView
                  bossxBalance={nodeState.bossxBalance}
                  accessKeys={accessKeys}
                  onGenerateKey={handleGenerateKey}
                  onGoToDashboard={handleGoToDashboard}
                />
              ) : activeMenu === 'deposit' ? (
                <DepositView
                  validatorUid={effectiveProfile.validatorUid}
                  bossxBalance={nodeState.bossxBalance}
                  usdtBalance={nodeState.usdtBalance}
                  depositHistory={nodeState.depositHistory}
                  onGoToAccessKey={handleGoToAccessKey}
                />
              ) : activeMenu === 'withdrawal' ? (
                <WithdrawalView
                  bossxBalance={nodeState.bossxBalance}
                  usdtBalance={nodeState.usdtBalance}
                  withdrawalHistory={nodeState.withdrawalHistory}
                  onWithdraw={handleWithdraw}
                  onGoToDeposit={handleGoToDeposit}
                />
              ) : activeMenu === 'p2p' ? (
                <PeerToPeerView
                  currentUid={currentUser.uid}
                  myValidatorUid={effectiveProfile.validatorUid}
                  bossxBalance={nodeState.bossxBalance}
                  transfers={p2pTransfers}
                  onLookupRecipient={handleLookupP2PRecipient}
                  onSendTransfer={handleSendP2PTransfer}
                />
              ) : activeMenu === 'market' ? (
                <InternalMarketView
                  bossxBalance={nodeState.bossxBalance}
                  usdtBalance={nodeState.usdtBalance}
                  btcBalance={nodeState.btcBalance}
                  marketHistory={nodeState.marketHistory}
                  onExecuteTrade={handleExecuteMarketTrade}
                  onGoToDeposit={handleGoToDeposit}
                />
              ) : activeMenu === 'square' ? (
                <BossXSquareView
                  currentUid={currentUser.uid}
                  myDisplayName={effectiveProfile.displayName}
                  myValidatorUid={effectiveProfile.validatorUid}
                  myPhotoURL={effectiveProfile.photoURL}
                  communityPosts={squarePosts}
                  feedItems={squareFeedItems}
                  feedUpdatedAtMs={feedUpdatedAtMs}
                  feedLoading={feedLoading}
                  feedRefreshing={feedRefreshing}
                  feedError={feedError}
                  onRefreshFeed={handleRefreshSquareFeed}
                  onPublishPost={handlePublishSquarePost}
                  onDeletePost={handleDeleteSquarePost}
                  onNavigateToMarket={handleGoToMarket}
                />
              ) : activeMenu === 'chatroom' ? (
                <ChatRoomView
                  currentUid={currentUser.uid}
                  myDisplayName={effectiveProfile.displayName}
                  myValidatorUid={effectiveProfile.validatorUid}
                  myPhotoURL={effectiveProfile.photoURL}
                  isOwner={isVerifiedOwner}
                  messages={chatMessages}
                  pins={chatPins}
                  onSendMessage={handleSendChatMessage}
                  onDeleteMessage={handleDeleteChatMessage}
                  onPinMessage={handlePinChatMessage}
                  onUnpinMessage={handleUnpinChatMessage}
                  onCopySuccess={showToast}
                />
              ) : activeMenu === 'referral' ? (
                <ReferralView
                  myValidatorUid={effectiveProfile.validatorUid}
                  bossxBalance={nodeState.bossxBalance}
                  myUpline={myUpline}
                  invitedMembers={invitedReferrals}
                  referralBonuses={referralBonuses}
                  canViewRegistrationRegistry={canViewRegistrationRegistry}
                  registrationRegistry={registrationRegistry}
                  onBindReferrer={handleBindReferrer}
                  onClaimReferralBonus={handleClaimReferralBonus}
                />
              ) : (
                <SettingsView
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onSetTheme={handleSetTheme}
                  profile={effectiveProfile}
                  onSignOut={handleHeaderSignOut}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

      <MobileBottomNav
        activeMenu={activeMenu}
        onSelectMenu={setActiveMenu}
        onOpenMenuDrawer={handleOpenMobileSidebar}
        unreadNewsCount={unreadNewsCount}
        unreadChatCount={unreadChatCount}
        hasProactiveAlert={hasProactiveAlert}
      />

      <BossXAgentPanel
        isOpen={agentOpen}
        sidebarCollapsed={sidebarCollapsed}
        telemetry={agentTelemetry}
        onClose={handleCloseAgent}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:right-5 md:bottom-5 z-50 max-w-sm rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-900 shadow-lg dark:border-[#25334D] dark:bg-[#0F172A] dark:text-slate-100"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
