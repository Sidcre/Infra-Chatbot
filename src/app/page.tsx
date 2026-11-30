'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Send,
  Server,
  Sparkles,
  Plus,
  Trash2,
  PanelLeft,
  Terminal,
  Activity,
  FileSearch,
  AlertTriangle,
  ClipboardPaste,
  ArrowDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { Markdown } from '@/components/infra/markdown';
import { Citations, SourceBadge, type Citation } from '@/components/infra/citations';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface KbSource {
  slug: string;
  name: string;
  baseUrl: string;
  description: string;
  chunks: number;
  pages: number;
}
interface KbInfo {
  model: string;
  dims: number;
  totalChunks: number;
  sources: KbSource[];
}
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'ask' | 'log';
  citations?: Citation[];
  signals?: { errorCodes: string[]; signals: string[] };
  error?: string;
  pending?: boolean;
}
interface ConversationMeta {
  id: string;
  title: string;
  createdAt: string;
  messages: number;
}

const EXAMPLE_QUESTIONS = [
  'Why is my Nginx returning 502 Bad Gateway?',
  'How do I check which process is using port 8080?',
  'Docker says "no space left on device" — how do I reclaim disk?',
  'How do I read the logs for a systemd service that crashed?',
  'What does Cloudflare error 522 mean and how do I fix it?',
  'How do I see live CPU/memory usage of my containers?',
];

const SAMPLE_LOG = `2026-11-24T09:14:02+00:00 prod-web-01 nginx: 2026/11/24 09:14:02 [error] 8921#8921: *47 connect() failed (111: Connection refused) while connecting to upstream, client: 10.0.7.22, server: api.example.com, request: "GET /health HTTP/1.1", upstream: "http://127.0.0.1:8081/health", host: "api.example.com"
2026-11-24T09:14:03+00:00 prod-web-01 nginx: 2026/11/24 09:14:03 [error] 8921#8921: *47 no live upstreams while connecting to upstream, client: 10.0.7.22, server: api.example.com, request: "GET /health HTTP/1.1", upstream: "http://app_backend/health", host: "api.example.com"
2026-11-24T09:14:05+00:00 prod-web-01 docker: time="2026-11-24T09:14:05.103" level=error msg="container app-backend-1 has exited with code 137"`;

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Home() {
  const { toast } = useToast();

  const [kb, setKb] = useState<KbInfo | null>(null);
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<'ask' | 'log'>('ask');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Load KB stats + conversation list on mount
  useEffect(() => {
    fetch('/api/kb')
      .then((r) => r.json())
      .then((d: KbInfo) => {
        if (!d.error) setKb(d);
      })
      .catch(() => {
        toast({ title: 'Failed to load knowledge base stats', variant: 'destructive' });
      });
    fetch('/api/conversations')
      .then((r) => r.json())
      .then((d) => setConversations(d.conversations ?? []))
      .catch(() => undefined);
  }, [toast]);

  async function send(text: string, forcedMode?: 'ask' | 'log') {
    const clean = text.trim();
    if (!clean || busy) return;
    const useMode = forcedMode ?? mode;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      mode: useMode,
    };
    const pendingMsg: ChatMessage = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      content: '',
      pending: true,
    };
    setMessages((m) => [...m, userMsg, pendingMsg]);
    setInput('');
    setBusy(true);
    scrollToBottom();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          mode: useMode === 'log' ? 'log' : 'auto', // ask tab auto-detects pasted logs
          conversationId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);

      setConversationId(data.conversationId);
      setMessages((m) =>
        m.map((msg) =>
          msg.id === pendingMsg.id
            ? {
                ...msg,
                pending: false,
                content: data.answer,
                mode: data.mode,
                citations: data.citations,
                signals: data.signals,
              }
            : msg
        )
      );
      // refresh conversation list in background
      fetch('/api/conversations')
        .then((r) => r.json())
        .then((d) => setConversations(d.conversations ?? []))
        .catch(() => undefined);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request failed';
      toast({ title: 'Assistant failed', description: msg, variant: 'destructive' });
      setMessages((m) =>
        m.map((mm) =>
          mm.id === pendingMsg.id
            ? { ...mm, pending: false, error: msg }
            : mm
        )
      );
    } finally {
      setBusy(false);
    }
  }

  async function loadConversation(id: string) {
    if (busy) return;
    setLoadingConv(true);
    try {
      const res = await fetch(`/api/conversations?id=${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'failed');
      setConversationId(id);
      setMessages(
        (data.messages ?? []).map((m: ChatMessage) => ({
          ...m,
          citations: Array.isArray(m.citations) ? m.citations : [],
        }))
      );
    } catch (e) {
      toast({
        title: 'Could not load conversation',
        description: e instanceof Error ? e.message : 'unknown error',
        variant: 'destructive',
      });
    } finally {
      setLoadingConv(false);
    }
  }

  async function deleteConversation(id: string) {
    await fetch(`/api/conversations?id=${id}`, { method: 'DELETE' }).catch(() => undefined);
    if (conversationId === id) {
      setConversationId(null);
      setMessages([]);
    }
    setConversations((c) => c.filter((x) => x.id !== id));
  }

  function newChat() {
    setConversationId(null);
    setMessages([]);
    setInput('');
    setMode('ask');
    inputRef.current?.focus();
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Button
          onClick={newChat}
          variant="outline"
          className="w-full justify-start gap-2 border-zinc-700 bg-transparent text-zinc-200 hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-300"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New incident
        </Button>
      </div>

      <div className="px-4 pb-1 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Knowledge base
        </p>
      </div>
      <div className="max-h-72 space-y-2 overflow-y-auto px-3 pb-2">
        {kb?.sources.map((s) => (
          <div
            key={s.slug}
            className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-2.5"
            title={s.description}
          >
            <div className="flex items-center gap-2">
              <SourceBadge slug={s.slug} />
              <p className="flex-1 truncate text-xs font-medium text-zinc-200">{s.name}</p>
              <span className="font-mono text-[10px] text-zinc-500">
                {s.pages}p · {s.chunks}c
              </span>
            </div>
            <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-zinc-500">
              {s.description}
            </p>
          </div>
        ))}
        {!kb && (
          <div className="space-y-2 px-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-zinc-900/60" />
            ))}
          </div>
        )}
      </div>

      <Separator className="bg-zinc-800" />

      <div className="px-4 pb-1 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          History
        </p>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
        {conversations.length === 0 && (
          <p className="px-1 py-2 text-[11px] text-zinc-600">No incidents yet.</p>
        )}
        {conversations.map((c) => (
          <div
            key={c.id}
            className={cn(
              'group flex items-center gap-1 rounded-md border px-2 py-1.5 transition-colors',
              c.id === conversationId
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-transparent hover:border-zinc-700 hover:bg-zinc-900/60'
            )}
          >
            <button
              onClick={() => loadConversation(c.id)}
              className="min-w-0 flex-1 truncate text-left text-xs text-zinc-300"
              title={c.title}
            >
              {c.title}
            </button>
            <button
              onClick={() => deleteConversation(c.id)}
              className="shrink-0 text-zinc-600 opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-400"
              aria-label={`Delete conversation: ${c.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className="border-t border-zinc-800 px-4 py-3">
        <p className="font-mono text-[10px] leading-relaxed text-zinc-600">
          {kb
            ? `${kb.totalChunks} chunks · ${kb.sources.length} sources · ${kb.model} (${kb.dims}d) · hybrid retrieval`
            : 'loading KB…'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="flex shrink-0 items-center gap-3 border-b border-zinc-800 bg-zinc-950/95 px-4 py-2.5">
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-zinc-400 hover:text-zinc-100"
              aria-label="Open sidebar"
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 border-zinc-800 bg-zinc-950 p-0">
            <SheetTitle className="sr-only">Knowledge base and history</SheetTitle>
            {sidebar}
          </SheetContent>
        </Sheet>

        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10">
          <Server className="h-5 w-5 text-emerald-400" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-50">
            Infra Runbook Assistant
          </h1>
          <p className="hidden truncate text-[11px] text-zinc-500 sm:block">
            RAG chatbot grounded in nginx, Docker, Linux &amp; Cloudflare runbooks
          </p>
        </div>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <Badge
            variant="outline"
            className="gap-1.5 border-zinc-700 bg-zinc-900 text-[11px] font-normal text-zinc-300"
          >
            <Activity className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            {kb ? `${kb.totalChunks} chunks indexed` : '…'}
          </Badge>
          <Badge
            variant="outline"
            className="hidden gap-1.5 border-zinc-700 bg-zinc-900 text-[11px] font-normal text-zinc-300 lg:inline-flex"
          >
            <Sparkles className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            {kb ? kb.model : '…'}
          </Badge>
        </div>
      </header>

      {/* Body */}
      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <aside className="hidden w-72 shrink-0 border-r border-zinc-800 bg-zinc-950 lg:block">
          <ScrollArea className="h-full">{sidebar}</ScrollArea>
        </aside>

        {/* Chat column */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ScrollArea className="min-h-0 flex-1">
            <div className="mx-auto w-full max-w-3xl px-4 py-6">
              {messages.length === 0 && !loadingConv && <EmptyState onAsk={send} onTryLog={send} />}
              {loadingConv && (
                <div className="space-y-3 py-8">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-24 animate-pulse rounded-xl bg-zinc-900/70" />
                  ))}
                </div>
              )}

              {messages.map((m) => (
                <MessageBubble key={m.id} message={m} />
              ))}
              <div ref={bottomRef} className="h-2" />
            </div>
          </ScrollArea>

          {/* Composer */}
          <div className="shrink-0 border-t border-zinc-800 bg-zinc-950/95 px-4 py-3">
            <div className="mx-auto w-full max-w-3xl">
              <div className="mb-2 flex items-center gap-2">
                <div
                  className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5"
                  role="tablist"
                  aria-label="Input mode"
                >
                  <button
                    role="tab"
                    aria-selected={mode === 'ask'}
                    onClick={() => setMode('ask')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                      mode === 'ask'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask a question
                  </button>
                  <button
                    role="tab"
                    aria-selected={mode === 'log'}
                    onClick={() => setMode('log')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                      mode === 'log'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                    Analyze a log
                  </button>
                </div>
                {mode === 'log' && !input && (
                  <button
                    onClick={() => setInput(SAMPLE_LOG)}
                    className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 transition-colors hover:text-emerald-300"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                    Load sample log
                  </button>
                )}
                <span className="ml-auto hidden text-[11px] text-zinc-600 sm:block">
                  {mode === 'ask' ? 'Enter to send · Shift+Enter for newline' : 'Paste any error log or stack trace'}
                </span>
              </div>

              <div className="flex items-end gap-2">
                <Textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (mode === 'ask' && e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      send(input);
                    }
                  }}
                  placeholder={
                    mode === 'ask'
                      ? 'e.g. Why is my Nginx returning 502 Bad Gateway?'
                      : 'Paste an error log, crash output or stack trace…'
                  }
                  rows={mode === 'log' ? 5 : 2}
                  className={cn(
                    'max-h-72 resize-none border-zinc-700 bg-zinc-900 text-zinc-100 placeholder:text-zinc-600 focus-visible:ring-emerald-500/40',
                    mode === 'log' && 'font-mono text-[12.5px]'
                  )}
                  aria-label={mode === 'ask' ? 'Your question' : 'Log output to analyze'}
                />
                <Button
                  onClick={() => send(input)}
                  disabled={busy || !input.trim()}
                  size="icon"
                  className="h-10 w-10 shrink-0 bg-emerald-600 text-zinc-950 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-600"
                  aria-label="Send"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message rendering
// ---------------------------------------------------------------------------
function MessageBubble({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    const isLog = message.mode === 'log';
    return (
      <div className="mb-4 flex justify-end">
        <div
          className={cn(
            'max-w-[88%] rounded-xl border px-3.5 py-2.5',
            isLog
              ? 'w-full border-zinc-700 bg-zinc-900'
              : 'border-emerald-500/30 bg-emerald-500/10'
          )}
        >
          {isLog ? (
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-relaxed text-zinc-300">
              {message.content}
            </pre>
          ) : (
            <p className="whitespace-pre-wrap text-sm text-zinc-100">{message.content}</p>
          )}
        </div>
      </div>
    );
  }

  // assistant
  return (
    <div className="mb-6">
      <div className="mb-1.5 flex items-center gap-2">
        <div className="flex h-6 w-6 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/10">
          <Server className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        </div>
        <span className="text-xs font-semibold text-zinc-300">Runbook Assistant</span>
        {message.mode === 'log' && (
          <Badge
            variant="outline"
            className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] font-normal text-amber-300"
          >
            <Terminal className="h-3 w-3" aria-hidden="true" />
            log analysis
          </Badge>
        )}
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3">
        {message.pending ? (
          <PendingAnswer />
        ) : message.error ? (
          <div className="flex items-start gap-2 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{message.error}</p>
          </div>
        ) : (
          <>
            {message.mode === 'log' && message.signals && message.signals.signals.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-zinc-500">Detected:</span>
                {message.signals.signals.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                  >
                    {s}
                  </span>
                ))}
                {message.signals.errorCodes.map((c) => (
                  <span
                    key={c}
                    className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300"
                  >
                    {c}
                  </span>
                ))}
              </div>
            )}
            <Markdown content={message.content} />
            {message.citations && <Citations citations={message.citations} />}
          </>
        )}
      </div>
    </div>
  );
}

function PendingAnswer() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, 3)), 1400);
    return () => clearInterval(id);
  }, []);
  const steps = [
    'embedding question (all-MiniLM-L6-v2)…',
    'searching the vector store (cosine + keyword)…',
    'grounding the LLM with retrieved runbooks…',
    'composing the answer with citations…',
  ];
  return (
    <div className="space-y-2 py-1" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        <span className="font-mono text-xs text-zinc-400">{steps[step]}</span>
      </div>
      <div className="space-y-1.5">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-3 animate-pulse rounded bg-zinc-800/80"
            style={{ width: `${90 - i * 18}%` }}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
function EmptyState({
  onAsk,
  onTryLog,
}: {
  onAsk: (q: string) => void;
  onTryLog: (log: string, mode: 'log') => void;
}) {
  return (
    <div className="py-4">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10">
          <BookOpen className="h-6 w-6 text-emerald-400" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-zinc-50">
          On-call answers, grounded in the docs
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-zinc-400">
          Ask an infrastructure question or paste an error log. Every answer cites the exact
          nginx, Docker, Linux or Cloudflare doc section it came from.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {EXAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => onAsk(q)}
            className="group flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5 text-left transition-all hover:border-emerald-500/40 hover:bg-zinc-900"
          >
            <FileSearch className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-emerald-400" aria-hidden="true" />
            <span className="text-xs leading-snug text-zinc-300">{q}</span>
            <ArrowDown className="ml-auto hidden h-3.5 w-3.5 shrink-0 rotate-[-90deg] text-zinc-600 group-hover:block" aria-hidden="true" />
          </button>
        ))}
      </div>

      <button
        onClick={() => onTryLog(SAMPLE_LOG, 'log')}
        className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-left transition-all hover:border-amber-500/50 hover:bg-amber-500/10"
      >
        <Terminal className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <span className="text-xs leading-snug text-zinc-300">
          <span className="font-medium text-amber-300">Try log analysis:</span> nginx{' '}
          <span className="font-mono">connect() failed (111: Connection refused)</span> and a
          container exited with code 137 — see what the runbook assistant diagnoses.
        </span>
      </button>
    </div>
  );
}
