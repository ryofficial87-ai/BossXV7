import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import type {AgentTelemetryPayload} from '../types/masternode';

interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface BossXAgentPanelProps {
  isOpen: boolean;
  sidebarCollapsed: boolean;
  telemetry: AgentTelemetryPayload;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Audit pembelian & redeem Access Key',
  'Cek skor disiplin & efisiensi kontrak',
  'Rekap performa harian terbaik vs terlambat',
  'Laporkan jumlah & waktu Claim to Wallet',
] as const;

function getTimeLabel(): string {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

async function fetchAgentJson<T>(
  url: string,
  body: unknown,
  signal: AbortSignal
): Promise<{response: Response; data: T}> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      signal,
      body: JSON.stringify(body),
    });

    const rawText = await response.text();
    const trimmed = rawText.trim();
    const isHtmlProxyError =
      trimmed.startsWith('<') || response.status === 502 || response.status === 504;

    if (isHtmlProxyError && attempt < maxAttempts && !signal.aborted) {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, 1200 * attempt);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, {once: true});
      });
      continue;
    }

    if (!trimmed) {
      throw new Error('Server tidak mengembalikan data.');
    }
    if (trimmed.startsWith('<')) {
      throw new Error(
        'Server AI sedang dimuat ulang atau sesi halaman perlu disegarkan. Silakan muat ulang halaman (F5) lalu klik Coba lagi.'
      );
    }

    let parsed: T;
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      throw new Error(`Respons server tidak valid (${response.status}).`);
    }
    return {response, data: parsed};
  }

  throw new Error('Gagal terhubung ke server BossX AI Agent.');
}

interface ThinkingIndicatorProps {
  ownerName: string;
  ownerUid: string;
  queryLabel: string;
}

function ThinkingIndicator({
  ownerName,
  ownerUid,
  queryLabel,
}: ThinkingIndicatorProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  const steps = useMemo(
    () => [
      `Memverifikasi identitas ${ownerName} (UID: ${ownerUid})`,
      'Membaca log beli Access Key, redeem & Power ON perdana',
      'Menghitung selisih aktivasi harian terhadap batas 06:00:01',
      `Mengaudit riwayat Claim to Wallet & menyusun jawaban (${queryLabel})`,
    ],
    [ownerName, ownerUid, queryLabel]
  );

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => window.clearInterval(timer);
  }, [queryLabel]);

  const progressPercent = Math.min(95, (elapsedMs / 6000) * 100);
  const activeStepIndex = Math.min(
    steps.length - 1,
    Math.floor(elapsedMs / 1200)
  );

  return (
    <div className="flex items-start">
      <div className="w-[92%] rounded-xl border border-[#C9A24D]/35 bg-gradient-to-br from-slate-50 to-white p-3.5 text-xs shadow-xs dark:border-[#E2BC5E]/25 dark:from-[#0E1729] dark:to-[#0B1221]">
        <div className="flex items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#9A7426] dark:text-[#E8C76A]">
            <Cpu className="h-3.5 w-3.5 animate-spin" />
            <span>BossX AI sedang berpikir...</span>
          </div>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
            {(elapsedMs / 1000).toFixed(1)}s
          </span>
        </div>

        <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#C9A24D] to-[#22D3EE] transition-[width] duration-100 ease-linear"
            style={{width: `${progressPercent}%`}}
          />
        </div>

        <ul className="mt-2.5 space-y-1.5">
          {steps.map((step, idx) => {
            const isDone = idx < activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            return (
              <li
                key={step}
                className={`flex items-start gap-2 text-[11px] leading-snug transition-opacity duration-200 ${
                  isDone
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : isCurrent
                      ? 'font-medium text-slate-900 dark:text-slate-100'
                      : 'text-slate-400 dark:text-slate-500 opacity-60'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-[#22C55E]" />
                ) : isCurrent ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-cyan-600 dark:text-[#22D3EE]" />
                ) : (
                  <span className="mt-1.5 ml-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" />
                )}
                <span>{step}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function BossXAgentPanel({
  isOpen,
  sidebarCollapsed,
  telemetry,
  onClose,
}: BossXAgentPanelProps) {
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState('audit pembuka');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ttsLoadingMsgId, setTtsLoadingMsgId] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const hasInitializedRef = useRef(false);
  const lastAlertStopRef = useRef<string | null>(telemetry.lastStoppedAtText);
  const lastFailedChatHistoryRef = useRef<AgentChatMessage[] | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;

  const stopAudio = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (isMountedRef.current) {
      setSpeakingMsgId(null);
      setTtsLoadingMsgId(null);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      chatAbortRef.current?.abort();
      chatAbortRef.current = null;
      stopAudio();
    };
  }, [stopAudio]);

  useEffect(() => {
    if (!isOpen) {
      stopAudio();
    }
  }, [isOpen, stopAudio]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length, isLoading, isOpen]);

  const speakMessage = useCallback(
    async (msgId: string, text: string) => {
      stopAudio();
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setTtsNotice(null);
      setTtsLoadingMsgId(msgId);

      try {
        const {response, data} = await fetchAgentJson<{
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        }>('/api/agent/tts', {text}, controller.signal);

        if (!isMountedRef.current || controller.signal.aborted) return;

        if (!response.ok || !data.audioBase64) {
          throw new Error(data.error || 'Voice briefing tidak tersedia.');
        }

        const audio = new Audio(
          `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`
        );
        audioRef.current = audio;
        setSpeakingMsgId(msgId);
        audio.onended = () => {
          if (isMountedRef.current) {
            setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
          }
          audioRef.current = null;
        };
        audio.onerror = () => {
          if (isMountedRef.current) {
            setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
          }
          audioRef.current = null;
        };
        await audio.play();
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        if (!isMountedRef.current) return;
        setSpeakingMsgId(null);
        const msg =
          err instanceof Error ? err.message : 'Gagal memutar voice briefing.';
        if (msg.toLowerCase().includes('play') || msg.toLowerCase().includes('interact')) {
          setTtsNotice('Klik tombol Dengar pada pesan untuk memutar suara.');
        } else {
          setTtsNotice(msg);
        }
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
        if (isMountedRef.current) {
          setTtsLoadingMsgId((curr) => (curr === msgId ? null : curr));
        }
      }
    },
    [stopAudio]
  );

  const requestGreeting = useCallback(async () => {
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;
    let timedOut = false;

    lastFailedChatHistoryRef.current = null;
    setThinkingLabel('audit pembuka');
    setIsLoading(true);
    setErrorText(null);
    setTtsNotice(null);
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 60000);

    try {
      const replyText = await (async () => {
        const {response, data} = await fetchAgentJson<{
          reply?: string;
          error?: string;
        }>(
          '/api/agent/chat',
          {
            mode: 'greeting',
            telemetry: telemetryRef.current,
          },
          controller.signal
        );
        if (!response.ok || !data.reply) {
          throw new Error(data.error || 'Gagal memuat laporan BossX AI Agent.');
        }
        return data.reply;
      })();

      if (!isMountedRef.current || controller.signal.aborted) return;

      const greetingMsg: AgentChatMessage = {
        id: `greet-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestamp: getTimeLabel(),
      };
      setMessages([greetingMsg]);

      if (voiceEnabledRef.current) {
        void speakMessage(greetingMsg.id, greetingMsg.text);
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      if (err instanceof Error && err.name === 'AbortError') {
        if (timedOut) {
          setErrorText('Koneksi ke BossX AI Agent melebihi batas waktu. Silakan klik Coba lagi.');
        }
      } else {
        setErrorText(
          err instanceof Error ? err.message : 'Terjadi kesalahan pada BossX AI Agent.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [speakMessage]);

  useEffect(() => {
    if (isOpen && !hasInitializedRef.current) {
      hasInitializedRef.current = true;
      void requestGreeting();
    }
  }, [isOpen, requestGreeting]);

  // Proactive 06:00:00 -> 06:00:01 stop warning inside chat feed when node auto-stops
  useEffect(() => {
    const stopText = telemetry.lastStoppedAtText;
    if (
      stopText &&
      stopText !== lastAlertStopRef.current &&
      !telemetry.isRunning &&
      telemetry.hasStarted &&
      telemetry.remainingSeconds > 0
    ) {
      lastAlertStopRef.current = stopText;
      if (hasInitializedRef.current) {
        const alertMsg: AgentChatMessage = {
          id: `proactive-${Date.now()}`,
          role: 'assistant',
          text:
            `Peringatan Tegas Bapak ${telemetry.ownerName} (UID: ${telemetry.ownerUid}): ` +
            `Node baru saja berhenti otomatis pada ${stopText} (jadwal 06:00:00). ` +
            `Segera aktifkan Power ON kembali agar tidak kehilangan potensi reward sebesar ${telemetry.rewardPerMinute.toFixed(8)} BossX setiap menit, sementara Masa Berlaku Validasi tetap berjalan mundur.`,
          timestamp: getTimeLabel(),
        };
        setMessages((curr) => [...curr, alertMsg]);
        if (voiceEnabledRef.current && isOpen) {
          void speakMessage(alertMsg.id, alertMsg.text);
        }
      }
    } else if (!stopText) {
      lastAlertStopRef.current = null;
    }
  }, [
    isOpen,
    speakMessage,
    telemetry.hasStarted,
    telemetry.isRunning,
    telemetry.lastStoppedAtText,
    telemetry.ownerName,
    telemetry.ownerUid,
    telemetry.remainingSeconds,
    telemetry.rewardPerMinute,
  ]);

  const dispatchChatHistory = async (
    historyToSend: AgentChatMessage[],
    labelText: string
  ) => {
    setThinkingLabel(labelText.slice(0, 28) + (labelText.length > 28 ? '...' : ''));
    setIsLoading(true);
    setErrorText(null);
    setTtsNotice(null);

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 60000);

    try {
      const replyText = await (async () => {
        const {response, data} = await fetchAgentJson<{
          reply?: string;
          error?: string;
        }>(
          '/api/agent/chat',
          {
            mode: 'chat',
            messages: historyToSend.map((m) => ({role: m.role, text: m.text})),
            telemetry: telemetryRef.current,
          },
          controller.signal
        );
        if (!response.ok || !data.reply) {
          throw new Error(data.error || 'Gagal menerima jawaban BossX AI Agent.');
        }
        return data.reply;
      })();

      if (!isMountedRef.current || controller.signal.aborted) return;

      lastFailedChatHistoryRef.current = null;
      const replyMsg: AgentChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestamp: getTimeLabel(),
      };
      setMessages((curr) => [...curr, replyMsg]);

      if (voiceEnabledRef.current) {
        void speakMessage(replyMsg.id, replyMsg.text);
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      lastFailedChatHistoryRef.current = historyToSend;
      if (err instanceof Error && err.name === 'AbortError') {
        if (timedOut) {
          setErrorText('Koneksi ke BossX AI Agent melebihi batas waktu. Silakan klik Coba lagi.');
        }
      } else {
        setErrorText(
          err instanceof Error ? err.message : 'Gagal menghubungi BossX AI Agent.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isLoading) return;

    const userMessage: AgentChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: getTimeLabel(),
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    setInputValue('');
    await dispatchChatHistory(nextHistory, trimmed);
  };

  const handleRetryLastFailed = () => {
    const failedHistory = lastFailedChatHistoryRef.current;
    if (failedHistory && failedHistory.length > 0) {
      const lastUser = [...failedHistory].reverse().find((m) => m.role === 'user');
      void dispatchChatHistory(failedHistory, lastUser?.text ?? 'pertanyaan terakhir');
      return;
    }
    void requestGreeting();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(inputValue);
  };

  if (!isOpen) return null;

  const isOffAfterStop =
    !telemetry.isRunning &&
    telemetry.hasStarted &&
    telemetry.remainingSeconds > 0 &&
    telemetry.lastStoppedAtText !== null;

  const latestActivationDelay =
    telemetry.dailyActivations.length > 0
      ? telemetry.dailyActivations[telemetry.dailyActivations.length - 1]
          .delayFormatted
      : '0 dtk';

  const delayDisplay =
    !telemetry.isRunning && telemetry.currentDelaySeconds > 0
      ? telemetry.currentDelayFormatted
      : latestActivationDelay;

  return (
    <aside
      role="dialog"
      aria-label="BossX AI Agent"
      className={`bossx-surface-gold fixed inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-50 flex h-[min(600px,calc(100dvh-8.75rem))] w-auto flex-col overflow-hidden rounded-2xl shadow-[0_24px_64px_rgba(15,23,42,0.28)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.85)] transition-all duration-200 sm:inset-x-auto sm:left-4 sm:w-[calc(100vw-2rem)] sm:max-w-[460px] md:bottom-4 md:h-[min(600px,calc(100dvh-5rem))] ${
        sidebarCollapsed ? 'lg:left-[92px]' : 'lg:left-[280px]'
      }`}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/85 px-3.5 py-3 dark:border-white/[0.08] dark:bg-[#0E1729]/90 sm:px-4 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#C9A24D]/45 bg-gradient-to-br from-[#C9A24D]/20 to-cyan-500/10 text-[#9A7426] dark:border-[#E2BC5E]/40 dark:text-[#E8C76A] sm:h-9 sm:w-9">
            <Bot className="h-4 w-4" strokeWidth={2.1} />
          </span>
          <div className="min-w-0 leading-tight">
            <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              BossX AI Agent
            </h3>
            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {telemetry.ownerName} · UID: {telemetry.ownerUid}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              setVoiceEnabled((prev) => {
                if (prev) stopAudio();
                return !prev;
              });
            }}
            aria-pressed={voiceEnabled}
            title={voiceEnabled ? 'Bisukan Voice Briefing' : 'Aktifkan Voice Briefing'}
            className={`flex h-9 sm:h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap sm:gap-1.5 ${
              voiceEnabled
                ? 'border-[#C9A24D]/45 bg-[#C9A24D]/15 text-[#9A7426] dark:border-[#E2BC5E]/40 dark:bg-[#E2BC5E]/15 dark:text-[#E8C76A]'
                : 'border-slate-200 bg-white text-slate-500 dark:border-white/[0.08] dark:bg-[#0B1221] dark:text-slate-400'
            }`}
          >
            {voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Suara</span>
          </button>

          <button
            type="button"
            onClick={() => void requestGreeting()}
            disabled={isLoading}
            title="Audit ulang status akun saat ini"
            className="flex h-9 sm:h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-cyan-500/50 hover:text-cyan-700 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#0B1221] dark:text-slate-300 dark:hover:border-[#22D3EE]/50 dark:hover:text-[#22D3EE] transition-colors whitespace-nowrap sm:gap-1.5"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Audit</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup BossX AI Agent"
            className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#0B1221] dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Audited Metrics Strip (#1 Skor Disiplin & Efisiensi Kontrak) */}
      <div className="grid shrink-0 grid-cols-2 gap-y-2 border-b border-slate-200/80 bg-white px-2 py-2.5 dark:border-white/[0.08] dark:bg-[#0B1221] sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-slate-200/80 sm:px-1 dark:sm:divide-white/[0.07]">
        <div className="px-2">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Status
          </p>
          <p
            className={`mt-0.5 text-[11px] font-semibold truncate ${
              telemetry.isRunning
                ? 'text-emerald-600 dark:text-[#22C55E]'
                : telemetry.hasStarted
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {telemetry.isRunning
              ? 'Aktif'
              : telemetry.hasStarted
                ? 'Off'
                : 'Standby'}
          </p>
        </div>

        <div className="px-2">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Efisiensi
          </p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E] tabular-nums truncate">
            {telemetry.disciplineMetrics.efficiencyPercent.toFixed(1)}%
          </p>
        </div>

        <div className="px-2">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Terlambat
          </p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 tabular-nums truncate">
            {delayDisplay}
          </p>
        </div>

        <div className="px-2">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Total Claim
          </p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums truncate">
            {telemetry.totalClaimedAmount.toFixed(4)}
          </p>
        </div>
      </div>

      {/* #4 Rekap Performa Harian Strip (when activations exist) */}
      {telemetry.dailyPerformance.totalActivations > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3.5 py-2 text-[11px] text-slate-600 dark:border-white/[0.06] dark:bg-[#0D1526] dark:text-slate-300">
          <span className="font-mono tabular-nums whitespace-nowrap">
            Aktivasi: {telemetry.dailyPerformance.totalActivations}x (Tepat:{' '}
            {telemetry.dailyPerformance.onTimeCount} · Telat:{' '}
            {telemetry.dailyPerformance.lateCount})
          </span>
          <span className="font-mono text-rose-600 dark:text-rose-400 tabular-nums truncate">
            Hilang: {telemetry.disciplineMetrics.totalMissedReward.toFixed(6)} BX
          </span>
        </div>
      )}

      {/* #2 Proactive Alert Banner (06:00:00 -> 06:00:01) */}
      {isOffAfterStop && (
        <div
          role="alert"
          className="flex shrink-0 items-start gap-2.5 border-b border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 leading-snug">
            <p className="font-semibold">
              Peringatan 06:00:00 · Node sedang OFF ({telemetry.currentDelayFormatted})
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums">
              Potensi reward terlewat: {telemetry.currentMissedReward.toFixed(8)} BossX (
              -{telemetry.rewardPerMinute.toFixed(6)}/mnt)
            </p>
          </div>
        </div>
      )}

      {/* Message Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((msg) => {
          const isSpeaking = speakingMsgId === msg.id;
          const isTtsLoading = ttsLoadingMsgId === msg.id;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-cyan-600 text-white dark:bg-[#00E5FF] dark:text-slate-950 font-medium'
                    : 'border border-slate-200/85 bg-slate-50 text-slate-800 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-200'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>BossX AI Agent</span>
                    </span>

                    <button
                      type="button"
                      disabled={isTtsLoading}
                      onClick={() => {
                        if (isSpeaking) {
                          stopAudio();
                        } else {
                          void speakMessage(msg.id, msg.text);
                        }
                      }}
                      className="flex items-center gap-1 rounded-md border border-slate-200/90 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-cyan-500/50 hover:text-cyan-700 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#0B1221] dark:text-slate-300 dark:hover:border-[#22D3EE]/50 dark:hover:text-[#22D3EE] transition-colors whitespace-nowrap"
                    >
                      {isSpeaking ? (
                        <>
                          <Square className="h-2.5 w-2.5 fill-current" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3 w-3" />
                          <span>{isTtsLoading ? 'Memuat...' : 'Dengar'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
                {msg.text}
              </div>
              <span className="mt-1 px-1 font-mono text-[10px] text-slate-400 tabular-nums">
                {msg.timestamp}
              </span>
            </div>
          );
        })}

        {isLoading && (
          <ThinkingIndicator
            ownerName={telemetry.ownerName}
            ownerUid={telemetry.ownerUid}
            queryLabel={thinkingLabel}
          />
        )}

        {ttsNotice && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 px-1">
            {ttsNotice}
          </p>
        )}

        {errorText && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p>{errorText}</p>
              <button
                type="button"
                onClick={handleRetryLastFailed}
                className="font-semibold underline hover:no-underline"
              >
                Coba lagi
              </button>
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* Quick Audit Prompts */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-white/[0.06] dark:bg-[#0B1221]">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={isLoading}
            onClick={() => void sendMessage(prompt)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-cyan-500/50 hover:text-cyan-700 disabled:opacity-50 dark:border-[#1F2D45] dark:bg-[#0E1729] dark:text-slate-300 dark:hover:border-[#22D3EE]/50 dark:hover:text-[#22D3EE] transition-colors whitespace-nowrap shrink-0"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-slate-200/80 bg-white p-3 dark:border-white/[0.08] dark:bg-[#0B101B]"
      >
        <label htmlFor="bossx-agent-input" className="sr-only">
          Tanya BossX AI Agent
        </label>
        <input
          id="bossx-agent-input"
          type="text"
          maxLength={500}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Tanyakan audit key, disiplin, atau claim..."
          disabled={isLoading}
          className="h-11 sm:h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-[#25334D] dark:bg-[#0E1729] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] dark:focus:bg-[#131F38]"
        />
        <button
          type="submit"
          disabled={isLoading || !inputValue.trim()}
          aria-label="Kirim pesan ke BossX AI Agent"
          className="bossx-btn-cyan flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl disabled:opacity-50 transition-all"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
