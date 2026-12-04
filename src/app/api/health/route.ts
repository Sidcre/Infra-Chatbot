import { NextResponse } from "next/server";
import { retrieve } from '@/lib/rag';

export async function GET() {
  try {
    // Test the RAG pipeline by doing a simple retrieval
    const chunks = await retrieve('test query', 1);
    return NextResponse.json({ 
      status: 'ok', 
      message: 'RAG pipeline is working',
      chunksRetrieved: chunks.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[api/health] RAG pipeline health check failed:', msg);
    return NextResponse.json({ 
      status: 'error', 
      message: 'RAG pipeline failed',
      error: msg,
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}