import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Globe,
  Loader2,
  Mic,
  Send,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';

const QUICK_CHIPS = [
  'Gastei 45 no mercado no Pix',
  'Abrir chamado: revisar backup',
  'Quero comprar um fone Bluetooth de 250',
];

const CREATED_BADGES = {
  transaction: {
    label: 'Lançamento salvo',
    icon: ArrowLeftRight,
    className:
      'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  },
  future_purchase: {
    label: 'Compra futura salva',
    icon: ShoppingBag,
    className:
      'bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-300',
  },
  ticket: {
    label: 'Chamado criado',
    icon: Ticket,
    className:
      'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
  },
};

function renderInlineFormatting(text, keyPrefix) {
  // Safely renders **bold** and *italic* without dangerouslySetInnerHTML
  const fmtRegex = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  const out = [];
  let lastIndex = 0;

  for (const match of text.matchAll(fmtRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      out.push(text.slice(lastIndex, start));
    }
    if (match[1]) {
      out.push(
        <strong key={`${keyPrefix}-b-${start}`} className="font-semibold">
          {match[1]}
        </strong>
      );
    } else if (match[2]) {
      out.push(
        <em key={`${keyPrefix}-i-${start}`} className="italic">
          {match[2]}
        </em>
      );
    }
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex));
  }
  return out;
}

function renderRichLine(line, isUser, lineKey) {
  const text = String(line || '');
  const linkClass = isUser
    ? 'underline decoration-indigo-200 underline-offset-2 hover:text-white break-all'
    : 'font-medium text-indigo-600 underline decoration-indigo-400/70 underline-offset-2 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 break-all';

  // Matches Markdown links [Label](https://...) or standalone URLs (https://...)
  const tokenRegex = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+)/g;
  const parts = [];
  let lastIndex = 0;

  for (const match of text.matchAll(tokenRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push(...renderInlineFormatting(text.slice(lastIndex, start), `${lineKey}-pre-${start}`));
    }

    if (match[1] && match[2]) {
      parts.push(
        <a
          key={`${lineKey}-md-${start}`}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {match[1]}
        </a>
      );
    } else if (match[3]) {
      // Avoid including trailing sentence punctuation in auto-linked URLs
      const cleanedUrl = match[3].replace(/[.,;:!?]+$/, '');
      const trailing = match[3].slice(cleanedUrl.length);
      parts.push(
        <a
          key={`${lineKey}-url-${start}`}
          href={cleanedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {cleanedUrl}
        </a>
      );
      if (trailing) parts.push(trailing);
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(...renderInlineFormatting(text.slice(lastIndex), `${lineKey}-tail-${lastIndex}`));
  }

  return parts;
}

function renderMessageContent(content, isUser) {
  const raw = String(content || '');
  const lines = raw.split('\n');
  const hasList = lines.some((l) => /^\s*(?:[-*•]\s+|\d+[.)]\s+)/.test(l));

  if (!hasList) {
    return renderRichLine(raw, isUser, 'p');
  }

  return lines.map((line, idx) => {
    const bulletMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    if (bulletMatch) {
      return (
        <div key={`li-${idx}`} className="flex items-start gap-1.5 pl-1">
          <span className="mt-[2px] shrink-0 text-[11px] opacity-75">•</span>
          <span className="min-w-0 flex-1">{renderRichLine(bulletMatch[1], isUser, `b-${idx}`)}</span>
        </div>
      );
    }

    const orderedMatch = line.match(/^\s*(\d+[.)])\s+(.+)$/);
    if (orderedMatch) {
      return (
        <div key={`ol-${idx}`} className="flex items-start gap-1.5 pl-0.5">
          <span className="shrink-0 font-semibold">{orderedMatch[1]}</span>
          <span className="min-w-0 flex-1">{renderRichLine(orderedMatch[2], isUser, `o-${idx}`)}</span>
        </div>
      );
    }

    if (line === '') {
      return <div key={`sp-${idx}`} className="h-2" />;
    }

    return (
      <div key={`ln-${idx}`}>{renderRichLine(line, isUser, `l-${idx}`)}</div>
    );
  });
}

function formatCompactTokens(value) {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    const v = num / 1_000_000;
    return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(2).replace(/0$/, '')}M`;
  }
  if (num >= 1_000) {
    const v = num / 1_000;
    return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(2).replace(/0$/, '')}K`;
  }
  return String(Math.round(num));
}

function getUsageBarColor(percent) {
  if (percent >= 95) return 'bg-rose-500';
  if (percent >= 80) return 'bg-amber-500';
  return 'bg-indigo-500';
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function pickSupportedAudioMimeType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (window.MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check errors
    }
  }
  return '';
}

function extensionFromMime(mime) {
  const base = String(mime || '').split(';')[0].toLowerCase();
  if (base.includes('mp4')) return 'm4a';
  if (base.includes('ogg')) return 'ogg';
  if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
  if (base.includes('wav')) return 'wav';
  return 'webm';
}

function formatTime(value) {
  if (!value) return '';
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export default function AssistantDrawer({ isOpen, onClose, onOpenSettings, isAdmin }) {
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState(null);
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingAudio, setSendingAudio] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const cancelAudioRef = useRef(false);

  const stopStreamAndTimer = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  }, []);

  const loadMessages = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [msgRes, usageRes] = await Promise.all([
        api.getAssistantMessages(),
        api.getAssistantUsage().catch(() => null),
      ]);
      setMessages(Array.isArray(msgRes?.messages) ? msgRes.messages : []);
      setStatus(msgRes?.status || null);
      if (usageRes) setUsage(usageRes);
    } catch (err) {
      setError(err.message || 'Erro ao carregar mensagens.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    loadMessages();

    function handleEsc(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', handleEsc);
    const focusTimer = setTimeout(() => textareaRef.current?.focus(), 120);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      clearTimeout(focusTimer);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelAudioRef.current = true;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopStreamAndTimer();
    };
  }, [isOpen, loadMessages, onClose, stopStreamAndTimer]);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, sending, isOpen]);

  async function handleSend(textOverride) {
    const text = String(textOverride ?? input).trim();
    if (!text || sending) return;

    setInput('');
    setError('');
    setSending(true);

    // Optimistic user bubble
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      id: tempId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const res = await api.sendAssistantMessage(text);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        res.assistantMessage,
      ]);
      if (res?.usage) {
        setUsage(res.usage);
      }

      if (res?.created_type) {
        window.dispatchEvent(
          new CustomEvent('rotina:data-updated', { detail: res.created_type })
        );
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput(text);
      setError(err.message || 'Erro ao enviar mensagem.');
    } finally {
      setSending(false);
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }

  async function handleClear() {
    if (clearing || messages.length === 0) return;
    try {
      setClearing(true);
      setError('');
      await api.clearAssistantMessages();
      setMessages([]);
    } catch (err) {
      setError(err.message || 'Erro ao limpar conversa.');
    } finally {
      setClearing(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  async function handleStartRecording() {
    if (sending || recording) return;
    setError('');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      setError(
        'Gravação de áudio não suportada neste navegador/endereço. Use localhost ou HTTPS.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioMimeType();
      const recorder = preferredMime
        ? new window.MediaRecorder(stream, { mimeType: preferredMime })
        : new window.MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      cancelAudioRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const shouldCancel = cancelAudioRef.current;
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        stopStreamAndTimer();

        if (shouldCancel || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size === 0) return;

        const ext = extensionFromMime(mimeType);
        setSending(true);
        setSendingAudio(true);
        setError('');
        try {
          const res = await api.sendAssistantAudio(blob, `audio-${Date.now()}.${ext}`);
          setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
          if (res?.usage) setUsage(res.usage);
          if (res?.created_type) {
            window.dispatchEvent(
              new CustomEvent('rotina:data-updated', { detail: res.created_type })
            );
          }
        } catch (err) {
          setError(err.message || 'Erro ao transcrever e processar o áudio.');
        } finally {
          setSending(false);
          setSendingAudio(false);
          setTimeout(() => textareaRef.current?.focus(), 40);
        }
      };

      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopStreamAndTimer();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setError(
          'Permissão do microfone negada. Libere o acesso nas configurações do navegador.'
        );
      } else {
        setError('Não foi possível acessar o microfone neste dispositivo.');
      }
    }
  }

  function handleCancelRecording() {
    cancelAudioRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopStreamAndTimer();
      }
    } else {
      stopStreamAndTimer();
    }
  }

  function handleSendRecording() {
    cancelAudioRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopStreamAndTimer();
      }
    }
  }

  if (!isOpen) return null;

  const hasGemini = Boolean(status?.hasGeminiKey);

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Left Sliding Messenger Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Assistente Rotina"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-r border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold tracking-tight">Assistente Rotina</h2>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasGemini ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {hasGemini
                    ? `Gemini ativo (${usage?.model || status?.geminiModel || 'gemini-2.5-flash'})`
                    : 'Gemini não configurado'}
                </span>
              </div>
              {usage && (
                <div
                  className="mt-1.5 grid grid-cols-3 gap-2"
                  title="Medidor local contabilizando chamadas feitas pelo Rotina (Mensageiro Web e Telegram)"
                >
                  {[
                    {
                      key: 'RPM',
                      current: usage.rpm || 0,
                      limit: usage.limits?.rpm || 15,
                      text: `${usage.rpm || 0}/${usage.limits?.rpm || 15}`,
                    },
                    {
                      key: 'TPM',
                      current: usage.tpm || 0,
                      limit: usage.limits?.tpm || 250000,
                      text: `${formatCompactTokens(usage.tpm || 0)}/${formatCompactTokens(
                        usage.limits?.tpm || 250000
                      )}`,
                    },
                    {
                      key: 'RPD',
                      current: usage.rpd || 0,
                      limit: usage.limits?.rpd || 500,
                      text: `${usage.rpd || 0}/${usage.limits?.rpd || 500}`,
                    },
                  ].map((item) => {
                    const pct = item.limit > 0 ? Math.min(100, (item.current / item.limit) * 100) : 0;
                    const barColor = getUsageBarColor(pct);
                    return (
                      <div key={item.key} className="min-w-0">
                        <div className="flex items-center justify-between gap-1 text-[9px] leading-none text-slate-500 dark:text-slate-400">
                          <span className="font-semibold tracking-wide">{item.key}</span>
                          <span className="truncate font-mono tabular-nums">{item.text}</span>
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${Math.max(item.current > 0 ? 4 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleClear}
              disabled={clearing || messages.length === 0}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-red-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
              title="Limpar conversa"
              aria-label="Limpar conversa"
            >
              {clearing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              title="Fechar (Esc)"
              aria-label="Fechar assistente"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Warning Banner when Gemini key is missing */}
        {status && !hasGemini && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            <span>Configure a chave do Gemini para ativar a IA.</span>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 font-semibold underline hover:no-underline"
              >
                Abrir Ajustes
              </button>
            )}
          </div>
        )}

        {/* Messages Area */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Carregando conversa...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-2 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold">Como posso ajudar hoje?</h3>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Registre despesas, receitas, parcelamentos, salve links em Compras Futuras ou abra
                chamados conversando naturalmente.
              </p>

              <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
                {QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSend(chip)}
                    disabled={sending}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-500/10"
                  >
                    “{chip}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const badgeInfo = !isUser && msg.meta?.created_type
                ? CREATED_BADGES[msg.meta.created_type]
                : !isUser && msg.meta?.action === 'web_search'
                  ? {
                      label: 'Pesquisa na web',
                      icon: Globe,
                      className:
                        'bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300',
                    }
                  : null;
              const BadgeIcon = badgeInfo?.icon;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? 'rounded-br-md bg-indigo-600 text-white'
                        : 'rounded-bl-md border border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-100'
                    }`}
                  >
                    {badgeInfo && (
                      <div
                        className={`mb-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeInfo.className}`}
                      >
                        <BadgeIcon className="h-3 w-3" />
                        <span>{badgeInfo.label}</span>
                      </div>
                    )}
                    {isUser && msg.meta?.input_type === 'audio' ? (
                      <div className="flex items-start gap-1.5">
                        <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-200" />
                        <div>{renderMessageContent(msg.content, isUser)}</div>
                      </div>
                    ) : (
                      <div>{renderMessageContent(msg.content, isUser)}</div>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-slate-400">
                    {formatTime(msg.created_at)}
                  </span>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start">
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                <span>{sendingAudio ? 'Transcrevendo e processando...' : 'Digitando...'}</span>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Error strip */}
        {error && (
          <div className="shrink-0 border-t border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-600 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Composer */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          {recording ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2">
              <div className="flex items-center gap-2 text-sm font-medium text-red-600 dark:text-red-300">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                <span>Gravando</span>
                <span className="font-mono text-xs tabular-nums">
                  {formatDuration(recordSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  title="Cancelar gravação"
                  aria-label="Cancelar gravação"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSendRecording}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500"
                  title="Enviar áudio"
                  aria-label="Enviar áudio"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Escreva uma mensagem... (Enter envia)"
                disabled={sending}
                className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-500"
              />
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={sending}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/60 dark:hover:text-indigo-400"
                aria-label="Gravar áudio"
                title="Gravar mensagem de voz"
              >
                <Mic className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={sending || !input.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
                aria-label="Enviar mensagem"
                title="Enviar (Enter)"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </div>
          )}
          <p className="mt-1.5 px-1 text-[10px] text-slate-400">
            Enter envia · Shift+Enter quebra linha · Microfone grava áudio · /limpar reinicia
          </p>
        </div>
      </aside>
    </div>
  );
}
