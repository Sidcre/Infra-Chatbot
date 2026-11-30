import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// GET /api/conversations            -> recent conversations
// GET /api/conversations?id=<id>    -> full messages of one conversation
// DELETE /api/conversations?id=<id> -> delete a conversation
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const conv = await db.conversation.findUnique({
        where: { id },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (!conv) {
        return NextResponse.json({ error: 'conversation not found' }, { status: 404 });
      }
      return NextResponse.json({
        id: conv.id,
        title: conv.title,
        createdAt: conv.createdAt,
        messages: conv.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          mode: m.mode,
          citations: m.citations ? JSON.parse(m.citations) : [],
          createdAt: m.createdAt,
        })),
      });
    }
    const conversations = await db.conversation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { messages: { select: { id: true } } },
    });
    return NextResponse.json({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        createdAt: c.createdAt,
        messages: c.messages.length,
      })),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'unexpected error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'id query param required' }, { status: 400 });
    }
    await db.conversation.delete({ where: { id } }).catch(() => null);
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'unexpected error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
