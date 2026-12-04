import {
  ArrowDown,
  ArrowLeftRight,
  CandlestickChart,
  Check,
  Copy,
  Cpu,
  Crown,
  Hash,
  MessageSquare,
  Pin,
  PinOff,
  Reply,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type {
  ChatChannelId,
  ChatMessageRecord,
  ChatPinRecord,
} from '../types/masternode';
import {sanitizeHttpUrl} from '../utils/masternodeEngine';

interface ChatRoomViewProps {
  currentUid: string;
  myDisplayName: string;
  myValidatorUid: string;
  myPhotoURL: string;
  isOwner: boolean;
  messages: ChatMessageRecord[];
  pins: Partial<Record<ChatChannelId, ChatPinRecord>>;
  onSendMessage: (input: {
    channelId: ChatChannelId;
    content: string;
    replyTo?: {
      id: string;
      authorValidatorUid: string;
      content: string;
    } | null;
  }) => Promise<{ok: boolean; message: string}>;
  onDeleteMessage: (messageId: string) => Promise<{ok: boolean; message: string}>;
  onPinMessage: (input: {
    channelId: ChatChannelId;
    messageId?: string;
    authorValidatorUid?: string;
    authorDisplayName?: string;
    content: string;
  }) => Promise<{ok: boolean; message: string}>;
  onUnpinMessage: (channelId: ChatChannelId) => Promise<{ok: boolean; message: string}>;
  onCopySuccess?: (message: string) => void;
}

interface ChannelMeta {
  id: ChatChannelId;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Hash;
}

const CHANNELS: ChannelMeta[] = [
  {
    id: 'umum',
    label: '#umum',
    shortLabel: 'Umum',
    description: 'Diskusi umum komunitas validator BossX, sapaan, dan berbagi info harian.',
    icon: MessageSquare,
  },
  {
    id: 'market',
    label: '#market',
    shortLabel: 'Market & Strategi',
    description: 'Bahas pergerakan BTC/USDT, strategi Internal Market BossX, dan manajemen aset.',
    icon: CandlestickChart,
  },
  {
    id: 'node',
    label: '#node',
    shortLabel: 'Bantuan Node',
    description: 'Tanya jawab Access Key, aktivasi pukul 06:00, klaim reward, Deposit & Withdrawal.',
    icon: Cpu,
  },
  {
    id: 'p2p',
    label: '#p2p',
    shortLabel: 'Koordinasi P2P',
    description: 'Koordinasi transfer BossX antar validator via @uid. Klik @uid untuk menyalin alamat.',
    icon: ArrowLeftRight,
  },
];

const COOLDOWN_SECONDS = 4;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatMessageTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timePart = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (sameDay) return timePart;
  const datePart = date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
  });
  return `${datePart} · ${timePart}`;
}

export function ChatRoomView({
  currentUid,
  myDisplayName,
  myValidatorUid,
  myPhotoURL,
  isOwner,
  messages,
  pins,
  onSendMessage,
  onDeleteMessage,
  onPinMessage,
  onUnpinMessage,
  onCopySuccess,
}: ChatRoomViewProps) {
  const [activeChannel, setActiveChannel] = useState<ChatChannelId>('umum');
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<ChatMessageRecord | null>(null);
  const [sending, setSending] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedUidKey, setCopiedUidKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pinningBusy, setPinningBusy] = useState(false);
  const [showCustomPinEditor, setShowCustomPinEditor] = useState(false);
  const [customPinText, setCustomPinText] = useState('');
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const prevChannelRef = useRef<ChatChannelId>(activeChannel);
  const prevMsgCountRef = useRef<number>(0);

  const [lastSeenByChannel, setLastSeenByChannel] = useState<
    Record<ChatChannelId, number>
  >(() => {
    const now = Date.now();
    return {
      umum: now,
      market: now,
      node: now,
      p2p: now,
    };
  });

  const activeChannelMeta = useMemo(
    () => CHANNELS.find((item) => item.id === activeChannel) ?? CHANNELS[0],
    [activeChannel]
  );

  const channelMessages = useMemo(
    () => messages.filter((item) => item.channelId === activeChannel),
    [activeChannel, messages]
  );

  const channelCounts = useMemo(() => {
    const counts: Record<ChatChannelId, number> = {
      umum: 0,
      market: 0,
      node: 0,
      p2p: 0,
    };
    const unread: Record<ChatChannelId, number> = {
      umum: 0,
      market: 0,
      node: 0,
      p2p: 0,
    };
    for (const msg of messages) {
      counts[msg.channelId] += 1;
      if (
        msg.channelId !== activeChannel &&
        msg.authorUid !== currentUid &&
        msg.createdAtMs > (lastSeenByChannel[msg.channelId] ?? 0)
      ) {
        unread[msg.channelId] += 1;
      }
    }
    return {counts, unread};
  }, [activeChannel, currentUid, lastSeenByChannel, messages]);

  const activePin = pins[activeChannel] ?? null;

  useEffect(() => {
    setLastSeenByChannel((prev) => ({
      ...prev,
      [activeChannel]: Date.now(),
    }));
  }, [activeChannel, channelMessages.length]);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = feedRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior,
    });
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    const container = feedRef.current;
    if (!container) return;

    const switchedChannel = prevChannelRef.current !== activeChannel;
    const countIncreased = channelMessages.length > prevMsgCountRef.current;
    prevChannelRef.current = activeChannel;
    prevMsgCountRef.current = channelMessages.length;

    if (switchedChannel) {
      window.requestAnimationFrame(() => {
        scrollToBottom('auto');
      });
      return;
    }

    if (countIncreased) {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceFromBottom < 140) {
        window.requestAnimationFrame(() => {
          scrollToBottom('smooth');
        });
      } else {
        setShowScrollBottom(true);
      }
    }
  }, [activeChannel, channelMessages.length, scrollToBottom]);

  const handleFeedScroll = () => {
    const container = feedRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  const handleCopyUid = async (validatorUid: string, keyId: string) => {
    const clean = validatorUid.trim().replace(/^@+/, '');
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(`@${clean}`);
      setCopiedUidKey(keyId);
      onCopySuccess?.(`@${clean} disalin — siap digunakan untuk transfer P2P.`);
      window.setTimeout(() => {
        setCopiedUidKey((prev) => (prev === keyId ? null : prev));
      }, 1800);
    } catch {
      onCopySuccess?.(`Salin manual: @${clean}`);
    }
  };

  const submitMessage = async () => {
    if (sending || cooldownLeft > 0) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setErrorText('Ketik pesan terlebih dahulu sebelum mengirim.');
      return;
    }
    setSending(true);
    setErrorText(null);

    const res = await onSendMessage({
      channelId: activeChannel,
      content: trimmed,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            authorValidatorUid: replyTarget.authorValidatorUid,
            content: replyTarget.content,
          }
        : null,
    });

    setSending(false);
    if (!res.ok) {
      setErrorText(res.message);
      return;
    }

    setDraft('');
    setReplyTarget(null);
    setCooldownLeft(COOLDOWN_SECONDS);
    window.requestAnimationFrame(() => {
      scrollToBottom('smooth');
    });
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitMessage();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage();
    }
  };

  const handleDelete = async (messageId: string) => {
    if (deletingId) return;
    setDeletingId(messageId);
    const res = await onDeleteMessage(messageId);
    setDeletingId(null);
    if (!res.ok) {
      setErrorText(res.message);
    }
  };

  const handlePinExistingMessage = async (msg: ChatMessageRecord) => {
    if (!isOwner || pinningBusy) return;
    setPinningBusy(true);
    const res = await onPinMessage({
      channelId: activeChannel,
      messageId: msg.id,
      authorValidatorUid: msg.authorValidatorUid,
      authorDisplayName: msg.authorDisplayName,
      content: msg.content,
    });
    setPinningBusy(false);
    if (!res.ok) {
      setErrorText(res.message);
    }
  };

  const handleSaveCustomPin = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOwner || pinningBusy) return;
    const trimmed = customPinText.trim();
    if (!trimmed) {
      setErrorText('Isi pengumuman pin tidak boleh kosong.');
      return;
    }
    setPinningBusy(true);
    const res = await onPinMessage({
      channelId: activeChannel,
      messageId: '',
      authorValidatorUid: myValidatorUid,
      authorDisplayName: myDisplayName,
      content: trimmed,
    });
    setPinningBusy(false);
    if (!res.ok) {
      setErrorText(res.message);
      return;
    }
    setCustomPinText('');
    setShowCustomPinEditor(false);
  };

  const handleUnpin = async () => {
    if (!isOwner || pinningBusy) return;
    setPinningBusy(true);
    const res = await onUnpinMessage(activeChannel);
    setPinningBusy(false);
    if (!res.ok) {
      setErrorText(res.message);
    }
  };

  const safeMyAvatar = sanitizeHttpUrl(myPhotoURL);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 sm:gap-5">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0C1018] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/12 text-[#9A7426] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]">
              <MessageSquare className="h-5 w-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                  Chat Room Validator
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-sm bg-emerald-500" />
                  Live Sync
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 sm:text-[13px]">
                Ruang diskusi real-time antar pemilik node BossX · klik{' '}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  @uid
                </span>{' '}
                anggota untuk menyalin alamat P2P.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 dark:border-white/[0.08] dark:bg-[#111827]">
              {safeMyAvatar ? (
                <img
                  src={safeMyAvatar}
                  alt={myDisplayName}
                  className="h-6 w-6 rounded-lg object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#C9A24D]/20 font-display text-[10px] font-bold text-[#8A691E] dark:text-[#E8C76A]">
                  {getInitials(myDisplayName)}
                </span>
              )}
              <span className="max-w-[130px] truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {myDisplayName}
              </span>
              <span className="rounded bg-[#C9A24D]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8A691E] dark:bg-[#E2BC5E]/15 dark:text-[#F3D78B]">
                @{myValidatorUid}
              </span>
              {isOwner && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/18 px-1.5 py-0.5 font-display text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  <Crown className="h-3 w-3" />
                  Owner
                </span>
              )}
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={() => setShowCustomPinEditor((prev) => !prev)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#C9A24D]/45 bg-[#C9A24D]/12 px-3 py-1.5 text-xs font-semibold text-[#8A691E] transition-colors hover:bg-[#C9A24D]/20 dark:border-[#E2BC5E]/40 dark:bg-[#E2BC5E]/12 dark:text-[#F3D78B]"
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{showCustomPinEditor ? 'Tutup Pin' : 'Pin Pengumuman'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Channel Selector Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CHANNELS.map((ch) => {
            const Icon = ch.icon;
            const isActive = activeChannel === ch.id;
            const unreadNum = channelCounts.unread[ch.id];
            const totalNum = channelCounts.counts[ch.id];

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveChannel(ch.id);
                  setErrorText(null);
                }}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all duration-150 ${
                  isActive
                    ? 'border-[#C9A24D]/55 bg-gradient-to-r from-[#C9A24D]/14 via-[#C9A24D]/6 to-transparent text-slate-950 shadow-xs dark:border-[#E2BC5E]/45 dark:from-[#E2BC5E]/16 dark:via-[#E2BC5E]/6 dark:to-transparent dark:text-white'
                    : 'border-slate-200/80 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-slate-100/70 dark:border-white/[0.07] dark:bg-white/[0.025] dark:text-slate-400 dark:hover:border-white/[0.14] dark:hover:text-slate-200'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                      isActive
                        ? 'border-[#C9A24D]/45 bg-[#C9A24D]/18 text-[#8A691E] dark:border-[#E2BC5E]/40 dark:text-[#F3D78B]'
                        : 'border-slate-200/80 bg-white text-slate-500 dark:border-white/[0.08] dark:bg-[#111827] dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-xs font-bold">
                      {ch.label}
                    </p>
                    <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {ch.shortLabel}
                    </p>
                  </div>
                </div>

                {unreadNum > 0 ? (
                  <span className="shrink-0 rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-700 dark:text-[#22D3EE] tabular-nums">
                    +{unreadNum}
                  </span>
                ) : (
                  <span className="shrink-0 font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {totalNum}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Channel Description + P2P Safety Reminder */}
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-xs text-slate-600 dark:border-white/[0.06] dark:bg-[#0A0E17] dark:text-slate-300">
            <Hash className="h-3.5 w-3.5 shrink-0 text-[#9A7426] dark:text-[#E8C76A]" />
            <span>{activeChannelMeta.description}</span>
          </div>

          {activeChannel === 'p2p' && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
              <span>
                Keamanan P2P: Selalu periksa nama &amp; <span className="font-mono font-bold">@uid</span> penerima langsung di menu Peer to Peer sebelum mengirim BOSSX. Master Owner (<span className="font-mono font-bold">@001x</span>) tidak pernah meminta kata sandi atau Access Key Anda.
              </span>
            </div>
          )}
        </div>

        {/* Owner Custom Pin Editor */}
        {isOwner && showCustomPinEditor && (
          <form
            onSubmit={handleSaveCustomPin}
            className="mt-3 flex flex-col gap-2 rounded-xl border border-[#C9A24D]/45 bg-[#C9A24D]/8 p-3 dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/8"
          >
            <label
              htmlFor="owner-custom-pin-input"
              className="text-xs font-semibold text-[#8A691E] dark:text-[#F3D78B]"
            >
              Sematkan Pengumuman Resmi di {activeChannelMeta.label}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="owner-custom-pin-input"
                type="text"
                maxLength={300}
                value={customPinText}
                onChange={(e) => setCustomPinText(e.target.value)}
                placeholder="Tulis pengumuman resmi untuk seluruh validator di channel ini..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0E17] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={pinningBusy || !customPinText.trim()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#C9A24D] px-4 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#E2BC5E]"
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{pinningBusy ? 'Menyimpan...' : 'Sematkan'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main Chat Container */}
      <section className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0C1018]">
        {/* Pinned Message Banner */}
        {activePin && (
          <div className="flex items-start justify-between gap-3 border-b border-[#C9A24D]/30 bg-gradient-to-r from-[#C9A24D]/14 via-[#C9A24D]/6 to-transparent px-4 py-2.5 dark:border-[#E2BC5E]/25 dark:from-[#E2BC5E]/14 dark:via-[#E2BC5E]/5">
            <div className="flex min-w-0 items-start gap-2.5">
              <Pin className="mt-0.5 h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#E8C76A]" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[#8A691E] dark:text-[#F3D78B]">
                    Pengumuman Disematkan
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    oleh {activePin.authorDisplayName} (@{activePin.authorValidatorUid || '001x'})
                  </span>
                </div>
                <p className="mt-0.5 break-words text-xs font-medium text-slate-800 dark:text-slate-100">
                  {activePin.content}
                </p>
              </div>
            </div>
            {isOwner && (
              <button
                type="button"
                disabled={pinningBusy}
                onClick={() => void handleUnpin()}
                title="Lepas sematan pengumuman"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300/80 bg-white/80 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-slate-300"
              >
                <PinOff className="h-3 w-3" />
                <span className="hidden sm:inline">Lepas</span>
              </button>
            )}
          </div>
        )}

        {/* Scrollable Message Feed */}
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          className="relative h-[430px] overflow-y-auto px-3 py-4 sm:h-[500px] sm:px-5"
        >
          {channelMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 text-slate-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-500">
                <MessageSquare className="h-6 w-6" />
              </div>
              <p className="mt-3 font-display text-sm font-bold text-slate-800 dark:text-slate-200">
                Belum ada percakapan di {activeChannelMeta.label}
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Mulai diskusi pertama bersama validator BossX lainnya melalui kolom pesan di bawah.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {channelMessages.map((msg) => {
                const isMine = msg.authorUid === currentUid;
                const isMasterOwner =
                  msg.authorIsOwner || msg.authorValidatorUid === '001x';
                const canDelete = isMine || isOwner;
                const safeAvatar = sanitizeHttpUrl(msg.authorPhotoURL);
                const isCopied = copiedUidKey === msg.id;

                return (
                  <article
                    key={msg.id}
                    className={`group flex gap-2.5 rounded-xl border p-3 transition-colors ${
                      isMasterOwner
                        ? 'border-[#C9A24D]/35 bg-gradient-to-r from-[#C9A24D]/[0.07] via-transparent to-transparent dark:border-[#E2BC5E]/25 dark:from-[#E2BC5E]/[0.08]'
                        : isMine
                          ? 'border-cyan-500/25 bg-cyan-500/[0.04] dark:border-[#00E5FF]/20 dark:bg-[#00E5FF]/[0.04]'
                          : 'border-slate-200/75 bg-slate-50/55 dark:border-white/[0.06] dark:bg-white/[0.02]'
                    }`}
                  >
                    {/* Avatar */}
                    <div className="shrink-0 pt-0.5">
                      {safeAvatar ? (
                        <img
                          src={safeAvatar}
                          alt={msg.authorDisplayName}
                          className="h-9 w-9 rounded-xl border border-slate-200/80 object-cover dark:border-white/[0.1]"
                        />
                      ) : (
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border font-display text-xs font-bold ${
                            isMasterOwner
                              ? 'border-[#C9A24D]/50 bg-[#C9A24D]/18 text-[#8A691E] dark:border-[#E2BC5E]/40 dark:text-[#F3D78B]'
                              : 'border-slate-200/80 bg-white text-slate-600 dark:border-white/[0.1] dark:bg-[#111827] dark:text-slate-300'
                          }`}
                        >
                          {getInitials(msg.authorDisplayName)}
                        </div>
                      )}
                    </div>

                    {/* Message Body */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {msg.authorDisplayName}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyUid(msg.authorValidatorUid, msg.id)
                            }
                            title={`Salin @${msg.authorValidatorUid} untuk P2P`}
                            className="inline-flex items-center gap-1 rounded bg-slate-200/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 transition-colors hover:bg-[#C9A24D]/20 hover:text-[#8A691E] dark:bg-white/[0.07] dark:text-slate-300 dark:hover:bg-[#E2BC5E]/20 dark:hover:text-[#F3D78B]"
                          >
                            <span>@{msg.authorValidatorUid}</span>
                            {isCopied ? (
                              <Check className="h-2.5 w-2.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 opacity-60" />
                            )}
                          </button>

                          {isMasterOwner && (
                            <span className="inline-flex items-center gap-1 rounded border border-[#C9A24D]/45 bg-[#C9A24D]/15 px-1.5 py-0.5 font-display text-[10px] font-bold text-[#8A691E] dark:border-[#E2BC5E]/35 dark:bg-[#E2BC5E]/15 dark:text-[#F3D78B]">
                              <Crown className="h-2.5 w-2.5" />
                              Master Owner
                            </span>
                          )}

                          {isMine && (
                            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-[#22D3EE]">
                              Anda
                            </span>
                          )}

                          <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                            {formatMessageTime(msg.createdAtMs)}
                          </span>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-75 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => setReplyTarget(msg)}
                            title="Balas pesan ini"
                            className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[11px] font-medium text-slate-500 hover:border-slate-200 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:border-white/[0.1] dark:hover:bg-white/[0.06] dark:hover:text-white"
                          >
                            <Reply className="h-3 w-3" />
                            <span className="hidden sm:inline">Balas</span>
                          </button>

                          {isOwner && (
                            <button
                              type="button"
                              disabled={pinningBusy}
                              onClick={() => void handlePinExistingMessage(msg)}
                              title="Sematkan di atas channel"
                              className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[11px] font-medium text-[#8A691E] hover:border-[#C9A24D]/40 hover:bg-[#C9A24D]/12 dark:text-[#E8C76A] dark:hover:border-[#E2BC5E]/35 dark:hover:bg-[#E2BC5E]/12"
                            >
                              <Pin className="h-3 w-3" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              disabled={deletingId === msg.id}
                              onClick={() => void handleDelete(msg.id)}
                              title="Hapus pesan"
                              className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[11px] font-medium text-rose-600 hover:border-rose-500/35 hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Reply Quote Block */}
                      {msg.replyToSnippet && (
                        <div className="mt-1.5 rounded-lg border-l-2 border-[#C9A24D] bg-slate-100/80 px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-[#E2BC5E] dark:bg-white/[0.04] dark:text-slate-300">
                          <span className="font-mono font-semibold text-[#8A691E] dark:text-[#F3D78B]">
                            @{msg.replyToAuthorUid || 'validator'}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="line-clamp-1 break-all">
                            {msg.replyToSnippet}
                          </span>
                        </div>
                      )}

                      <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-800 dark:text-slate-100">
                        {msg.content}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              className="sticky bottom-2 left-1/2 z-10 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-xl border border-[#C9A24D]/50 bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#8A691E] shadow-md backdrop-blur-md hover:bg-white dark:border-[#E2BC5E]/40 dark:bg-[#0D1322]/95 dark:text-[#F3D78B]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Ke pesan terbaru</span>
            </button>
          )}
        </div>

        {/* Message Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-slate-200/80 bg-slate-50/75 p-3 dark:border-white/[0.08] dark:bg-[#0A0E17] sm:p-4"
        >
          {replyTarget && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#C9A24D]/40 bg-[#C9A24D]/10 px-3 py-2 text-xs dark:border-[#E2BC5E]/30 dark:bg-[#E2BC5E]/10">
              <div className="min-w-0">
                <p className="font-semibold text-[#8A691E] dark:text-[#F3D78B]">
                  Membalas {replyTarget.authorDisplayName} (@{replyTarget.authorValidatorUid})
                </p>
                <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                  {replyTarget.content}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                aria-label="Batalkan balasan"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {errorText && (
            <p className="mb-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorText}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="relative flex-1">
              <textarea
                rows={2}
                maxLength={400}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (errorText) setErrorText(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder={`Kirim pesan ke ${activeChannelMeta.label}... (Enter untuk kirim, Shift+Enter baris baru)`}
                className="w-full resize-none rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#C9A24D] focus:outline-none dark:border-white/[0.12] dark:bg-[#0C1018] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                {draft.length}/400
              </span>

              <button
                type="submit"
                disabled={sending || cooldownLeft > 0 || !draft.trim()}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#C9A24D] to-[#B68D37] px-4 py-2 font-display text-xs font-bold text-slate-950 shadow-xs transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 dark:from-[#E2BC5E] dark:to-[#C9A24D]"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {sending
                    ? 'Mengirim...'
                    : cooldownLeft > 0
                      ? `Tunggu ${cooldownLeft}d`
                      : 'Kirim'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
