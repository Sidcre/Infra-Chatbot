import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { EMBED_MODEL, EMBED_DIMS } from '@/lib/rag';

// GET /api/kb — knowledge base stats for the sidebar
export async function GET() {
  try {
    const sources = await db.source.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true, baseUrl: true, description: true },
    });
    const grouped = await db.docChunk.groupBy({
      by: ['sourceId'],
      _count: { _all: true },
    });
    const countFor = (id: string) =>
      grouped.find((g) => g.sourceId === id)?._count?._all ?? 0;

    const pages = await db.docChunk.groupBy({ by: ['sourceId', 'url'] });
    const pagesFor = (id: string) =>
      pages.filter((p) => p.sourceId === id).length;

    const totalChunks = await db.docChunk.count();

    return NextResponse.json({
      model: EMBED_MODEL,
      dims: EMBED_DIMS,
      totalChunks,
      sources: sources.map((s) => ({
        slug: s.slug,
        name: s.name,
        baseUrl: s.baseUrl,
        description: s.description,
        chunks: countFor(s.id),
        pages: pagesFor(s.id),
      })),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'unexpected error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
