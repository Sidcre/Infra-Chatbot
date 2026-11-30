import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  retrieve,
  analyzeLog,
  buildContextBlock,
  buildFallbackAnswer,
  ASK_SYSTEM_PROMPT,
  LOG_SYSTEM_PROMPT,
  type RetrievedChunk,
} from '@/lib/rag';
import { chatCompletion, type ChatMessage } from '@/lib/llm';

export const maxDuration = 60;

interface ChatBody {
  message?: string;
  mode?: 'ask' | 'log' | 'auto';
  conversationId?: string;
}

interface Citation extends RetrievedChunk {
  index: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatBody;
    const message = (body.message ?? '').trim();
    if (!message) {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }
    if (message.length > 12000) {
      return NextResponse.json({ error: 'message too long (max 12000 chars)' }, { status: 400 });
    }

    // 1. Route mode (explicit or auto-detected from log shape)
    const signals = analyzeLog(message);
    const requested = body.mode ?? 'auto';
    const mode = requested === 'auto' ? (signals.isLog ? 'log' : 'ask') : requested;

    // 2. Retrieve grounded context
    const query = mode === 'log' ? signals.query || message : message;
    const keywordBoost: Record<string, number> = {};
    if (mode === 'log') {
      for (const code of signals.errorCodes) keywordBoost[code] = 0.15;
      for (const s of signals.signals) keywordBoost[s.split(' ')[0]] = 0.1;
    }
    const chunks = await retrieve(query, mode === 'log' ? 8 : 6, { keywordBoost });

    // 3. Conversation bookkeeping + prior turns for follow-ups
    let conversationId = body.conversationId ?? null;
    let prior: { role: string; content: string }[] = [];
    if (conversationId) {
      const exists = await db.conversation.findUnique({ where: { id: conversationId } });
      if (!exists) conversationId = null;
    }
    if (conversationId) {
      const history = await db.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'asc' },
        take: 6,
      });
      // keep last 2 turns (4 messages) if available
      prior = history.slice(-4).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 600),
      }));
    }
    if (!conversationId) {
      const conv = await db.conversation.create({
        data: { title: message.replace(/\s+/g, ' ').slice(0, 70) || 'New incident' },
      });
      conversationId = conv.id;
    }

    // 4. Build the RAG prompt
    const contextBlock = buildContextBlock(chunks);
    const systemPrompt = mode === 'log' ? LOG_SYSTEM_PROMPT : ASK_SYSTEM_PROMPT;
    const userPayload =
      mode === 'log'
        ? `DETECTED SIGNALS: ${[...signals.errorCodes, ...signals.signals].join(', ') || 'none'}\n\nLOG OUTPUT FROM THE USER:\n"""\n${message.slice(0, 6000)}\n"""\n\nRETRIEVED RUNBOOK CONTEXT:\n${contextBlock}`
        : `QUESTION: ${message}\n\nRETRIEVED RUNBOOK CONTEXT:\n${contextBlock}`;

    // LLM call with graceful degradation: if the provider is unreachable/
    // rejects auth, still answer from local retrieval with citations
    // instead of erroring out.
    let answer = '';
    let degraded = false;
    try {
      const chatMessages: ChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...prior.map((p) => ({
          role: p.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: p.content,
        })),
        { role: 'user', content: userPayload },
      ];
      answer = await chatCompletion(chatMessages, 0.2);
    } catch (llmErr) {
      degraded = true;
      const reason = llmErr instanceof Error ? llmErr.message.slice(0, 120) : 'LLM provider error';
      console.error('[api/chat] LLM call failed, falling back to retrieval-only:', reason);
      answer = buildFallbackAnswer(mode, chunks, reason, {
        errorCodes: signals.errorCodes,
        signals: signals.signals,
      });
    }
    if (!answer) {
      return NextResponse.json({ error: 'LLM returned an empty answer' }, { status: 502 });
    }

    // 5. Persist the turn
    const citations: Citation[] = chunks.map((c, i) => ({ ...c, index: i + 1 }));
    await db.message.createMany({
      data: [
        { conversationId, role: 'user', content: message.slice(0, 6000), mode },
        {
          conversationId,
          role: 'assistant',
          content: answer,
          mode,
          citations: JSON.stringify(citations),
        },
      ],
    });

    return NextResponse.json({
      conversationId,
      mode,
      degraded,
      answer,
      citations,
      signals: { errorCodes: signals.errorCodes, signals: signals.signals },
      retrieved: chunks.length,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'unexpected error';
    console.error('[api/chat] failed:', e instanceof Error ? e.stack ?? msg : msg);
    return NextResponse.json({ error: `RAG pipeline failed: ${msg}` }, { status: 500 });
  }
}
