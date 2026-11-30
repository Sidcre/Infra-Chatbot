/**
 * Knowledge-base ingestion pipeline for the Infra Runbook Assistant.
 *
 * Nginx + Linux man pages: HTML -> section-aware extraction (extract-lib.ts)
 * Docker + Cloudflare: official markdown endpoints (.md / index.md)
 * Chunks -> all-MiniLM-L6-v2 embeddings -> SQLite via Prisma.
 *
 * Run: node --experimental-strip-types scripts/ingest-kb.ts
 */
import { PrismaClient } from '@prisma/client';
import { pipeline } from '@huggingface/transformers';
import { extractBlocks, type Block } from './extract-lib.ts';

const prisma = new PrismaClient();
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' };

interface Page {
  title: string;
  url: string; // canonical URL (stored in citations)
  fetchUrl: string; // actual URL to fetch (markdown endpoint for SPA docs)
  format: 'html' | 'markdown';
}

interface SourceDef {
  slug: string;
  name: string;
  baseUrl: string;
  description: string;
  pages: Page[];
}

// ---------------------------------------------------------------------------
// Curated knowledge base: free public docs, troubleshooting-oriented
// ---------------------------------------------------------------------------
const SOURCES: SourceDef[] = [
  {
    slug: 'nginx',
    name: 'Nginx Documentation',
    baseUrl: 'https://nginx.org/en/docs/',
    description: 'Official nginx.org module and how-to docs: proxying, upstreams, load balancing, TLS, logging.',
    pages: [
      { title: 'Using nginx as HTTP load balancer', url: 'https://nginx.org/en/docs/http/load_balancing.html', fetchUrl: 'https://nginx.org/en/docs/http/load_balancing.html', format: 'html' },
      { title: 'ngx_http_proxy_module (proxy_pass, 502/504 handling)', url: 'https://nginx.org/en/docs/http/ngx_http_proxy_module.html', fetchUrl: 'https://nginx.org/en/docs/http/ngx_http_proxy_module.html', format: 'html' },
      { title: 'ngx_http_upstream_module (server pools, max_fails)', url: 'https://nginx.org/en/docs/http/ngx_http_upstream_module.html', fetchUrl: 'https://nginx.org/en/docs/http/ngx_http_upstream_module.html', format: 'html' },
      { title: 'ngx_http_core_module (listen, worker_connections, 444)', url: 'https://nginx.org/en/docs/http/ngx_http_core_module.html', fetchUrl: 'https://nginx.org/en/docs/http/ngx_http_core_module.html', format: 'html' },
      { title: 'Configuring HTTPS servers', url: 'https://nginx.org/en/docs/http/configuring_https_servers.html', fetchUrl: 'https://nginx.org/en/docs/http/configuring_https_servers.html', format: 'html' },
      { title: 'Core module (error_log, worker_processes)', url: 'https://nginx.org/en/docs/ngx_core_module.html', fetchUrl: 'https://nginx.org/en/docs/ngx_core_module.html', format: 'html' },
      { title: 'ngx_http_log_module (access_log)', url: 'https://nginx.org/en/docs/http/ngx_http_log_module.html', fetchUrl: 'https://nginx.org/en/docs/http/ngx_http_log_module.html', format: 'html' },
      { title: 'ngx_http_fastcgi_module (PHP/FastCGI 502s)', url: 'https://nginx.org/en/docs/http/ngx_http_fastcgi_module.html', fetchUrl: 'https://nginx.org/en/docs/http/ngx_http_fastcgi_module.html', format: 'html' },
    ],
  },
  {
    slug: 'docker',
    name: 'Docker Docs',
    baseUrl: 'https://docs.docker.com/',
    description: 'Official Docker docs: daemon troubleshooting, disk space/pruning, container logs, events, inspect, networks.',
    pages: [
      { title: 'Troubleshooting the Docker daemon', url: 'https://docs.docker.com/engine/daemon/troubleshoot/', fetchUrl: 'https://docs.docker.com/engine/daemon/troubleshoot.md', format: 'markdown' },
      { title: 'docker system prune (reclaim disk space)', url: 'https://docs.docker.com/reference/cli/docker/system/prune/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/system/prune.md', format: 'markdown' },
      { title: 'docker system df (disk usage)', url: 'https://docs.docker.com/reference/cli/docker/system/df/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/system/df.md', format: 'markdown' },
      { title: 'docker logs (read container output)', url: 'https://docs.docker.com/reference/cli/docker/container/logs/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/container/logs.md', format: 'markdown' },
      { title: 'docker stats (live resource usage)', url: 'https://docs.docker.com/reference/cli/docker/container/stats/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/container/stats.md', format: 'markdown' },
      { title: 'docker inspect', url: 'https://docs.docker.com/reference/cli/docker/inspect/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/inspect.md', format: 'markdown' },
      { title: 'docker ps / container ls', url: 'https://docs.docker.com/reference/cli/docker/container/ls/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/container/ls.md', format: 'markdown' },
      { title: 'docker system events', url: 'https://docs.docker.com/reference/cli/docker/system/events/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/system/events.md', format: 'markdown' },
      { title: 'docker network inspect', url: 'https://docs.docker.com/reference/cli/docker/network/inspect/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/network/inspect.md', format: 'markdown' },
      { title: 'docker compose logs', url: 'https://docs.docker.com/reference/cli/docker/compose/logs/', fetchUrl: 'https://docs.docker.com/reference/cli/docker/compose/logs.md', format: 'markdown' },
      { title: 'Prune unused Docker objects', url: 'https://docs.docker.com/engine/manage-resources/pruning/', fetchUrl: 'https://docs.docker.com/engine/manage-resources/pruning.md', format: 'markdown' },
      { title: 'Configure remote access (docker.sock permissions)', url: 'https://docs.docker.com/engine/daemon/remote-access/', fetchUrl: 'https://docs.docker.com/engine/daemon/remote-access.md', format: 'markdown' },
      { title: 'Container logging drivers', url: 'https://docs.docker.com/engine/logging/', fetchUrl: 'https://docs.docker.com/engine/logging.md', format: 'markdown' },
    ],
  },
  {
    slug: 'linux',
    name: 'Linux Man Pages (man7.org)',
    baseUrl: 'https://man7.org/linux/man-pages/',
    description: 'Linux man-pages project: ss, lsof, netstat, journalctl, dmesg, ps, top, df, du, kill, signals, iptables, syslog.',
    pages: [
      { title: 'ss(8) — investigate sockets (which process listens on a port)', url: 'https://man7.org/linux/man-pages/man8/ss.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/ss.8.html', format: 'html' },
      { title: 'lsof(8) — list open files', url: 'https://man7.org/linux/man-pages/man8/lsof.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/lsof.8.html', format: 'html' },
      { title: 'netstat(8) — network statistics', url: 'https://man7.org/linux/man-pages/man8/netstat.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/netstat.8.html', format: 'html' },
      { title: 'journalctl(1) — query the systemd journal', url: 'https://man7.org/linux/man-pages/man1/journalctl.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/journalctl.1.html', format: 'html' },
      { title: 'systemd-journald.service(8) — journal daemon', url: 'https://man7.org/linux/man-pages/man8/systemd-journald.service.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/systemd-journald.service.8.html', format: 'html' },
      { title: 'ps(1) — report a snapshot of processes', url: 'https://man7.org/linux/man-pages/man1/ps.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/ps.1.html', format: 'html' },
      { title: 'top(1) — display Linux processes', url: 'https://man7.org/linux/man-pages/man1/top.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/top.1.html', format: 'html' },
      { title: 'free(1) — memory usage', url: 'https://man7.org/linux/man-pages/man1/free.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/free.1.html', format: 'html' },
      { title: 'df(1) — file system disk space usage', url: 'https://man7.org/linux/man-pages/man1/df.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/df.1.html', format: 'html' },
      { title: 'du(1) — estimate file space usage', url: 'https://man7.org/linux/man-pages/man1/du.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/du.1.html', format: 'html' },
      { title: 'kill(1) — terminate a process', url: 'https://man7.org/linux/man-pages/man1/kill.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/kill.1.html', format: 'html' },
      { title: 'dmesg(1) — print or control kernel ring buffer', url: 'https://man7.org/linux/man-pages/man1/dmesg.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/dmesg.1.html', format: 'html' },
      { title: 'signal(7) — overview of signals', url: 'https://man7.org/linux/man-pages/man7/signal.7.html', fetchUrl: 'https://man7.org/linux/man-pages/man7/signal.7.html', format: 'html' },
      { title: 'iptables(8) — firewall administration', url: 'https://man7.org/linux/man-pages/man8/iptables.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/iptables.8.html', format: 'html' },
      { title: 'mount(8) — mount filesystems', url: 'https://man7.org/linux/man-pages/man8/mount.8.html', fetchUrl: 'https://man7.org/linux/man-pages/man8/mount.8.html', format: 'html' },
      { title: 'uptime(1) — how long system has been running', url: 'https://man7.org/linux/man-pages/man1/uptime.1.html', fetchUrl: 'https://man7.org/linux/man-pages/man1/uptime.1.html', format: 'html' },
      { title: 'syslog(3) — system logger', url: 'https://man7.org/linux/man-pages/man3/syslog.3.html', fetchUrl: 'https://man7.org/linux/man-pages/man3/syslog.3.html', format: 'html' },
    ],
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare Docs',
    baseUrl: 'https://developers.cloudflare.com/',
    description: 'Cloudflare support docs: 5xx error codes (500/502/504/520/522), DNS and SSL troubleshooting.',
    pages: [
      { title: 'Cloudflare 5XX errors overview', url: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/', fetchUrl: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/index.md', format: 'markdown' },
      { title: 'Error 502 / 504 — bad gateway, timeouts', url: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-502-504/', fetchUrl: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-502-504/index.md', format: 'markdown' },
      { title: 'Error 520 — origin returned an unknown error', url: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-520/', fetchUrl: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-520/index.md', format: 'markdown' },
      { title: 'Error 522 — connection timed out', url: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-522/', fetchUrl: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-522/index.md', format: 'markdown' },
      { title: 'Error 500 — internal server error', url: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-500/', fetchUrl: 'https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-500/index.md', format: 'markdown' },
      { title: 'Troubleshooting DNS records', url: 'https://developers.cloudflare.com/dns/troubleshooting/', fetchUrl: 'https://developers.cloudflare.com/dns/troubleshooting/index.md', format: 'markdown' },
      { title: 'General SSL/TLS errors', url: 'https://developers.cloudflare.com/ssl/troubleshooting/general-ssl-errors/', fetchUrl: 'https://developers.cloudflare.com/ssl/troubleshooting/general-ssl-errors/index.md', format: 'markdown' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Chunking
// ---------------------------------------------------------------------------
const CHUNK_TARGET = 900;
const CHUNK_OVERLAP = 180;

function cleanText(s: string): string {
  return (s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** markdown -> Block[] using heading lines as section markers */
function markdownToBlocks(md: string, pageTitle: string): Block[] {
  const blocks: Block[] = [];
  const lines = md.split('\n');
  let buf: string[] = [];
  const flushPara = () => {
    const t = cleanText(buf.join('\n'));
    if (t.length >= 25) blocks.push({ kind: 'content', text: t });
    buf = [];
  };
  for (const line of lines) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara();
      const text = cleanText(h[2]);
      if (text) blocks.push({ kind: 'heading', text: text.slice(0, 200) });
      continue;
    }
    if (line.trim() === '') {
      flushPara();
      continue;
    }
    buf.push(line);
    // keep code blocks as separate blocks
    if (buf.length > 30) flushPara();
  }
  flushPara();
  // remove leading heading duplicates of the page title
  return blocks;
}

interface RawChunk {
  title: string;
  section: string;
  content: string;
}

function chunkBlocks(blocks: Block[], pageTitle: string): RawChunk[] {
  const chunks: RawChunk[] = [];
  let section = pageTitle;
  let buf: string[] = [];
  let bufLen = 0;

  const flush = () => {
    const content = buf.join('\n').trim();
    if (content.length >= 150) chunks.push({ title: pageTitle, section, content });
    const tail = content.slice(-CHUNK_OVERLAP);
    buf = tail ? [tail] : [];
    bufLen = tail.length;
  };

  for (const b of blocks) {
    if (b.kind === 'heading') {
      flush();
      section = b.text;
      continue;
    }
    for (const piece of b.text.split('\n')) {
      const p = piece.trim();
      if (!p) continue;
      buf.push(p);
      bufLen += p.length + 1;
      if (bufLen >= CHUNK_TARGET) flush();
    }
  }
  flush();
  return chunks.filter((c) => c.content.length >= 150);
}

// ---------------------------------------------------------------------------
// Embedding
// ---------------------------------------------------------------------------
const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

async function embedBatch(extractor: any, texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16);
    const results = await Promise.all(
      batch.map((t) => extractor(t, { pooling: 'mean', normalize: true }))
    );
    for (const r of results) out.push(Array.from(r.data as Float32Array));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const started = Date.now();
  console.log('Loading embedding model:', MODEL_ID);
  const extractor = await pipeline('feature-extraction', MODEL_ID, { dtype: 'q8' });

  const allChunks: {
    sourceSlug: string;
    url: string;
    title: string;
    section: string;
    content: string;
  }[] = [];

  for (const src of SOURCES) {
    console.log(`\n=== Source: ${src.name} (${src.pages.length} pages) ===`);
    await prisma.source.upsert({
      where: { slug: src.slug },
      update: { name: src.name, baseUrl: src.baseUrl, description: src.description },
      create: { slug: src.slug, name: src.name, baseUrl: src.baseUrl, description: src.description },
    });

    for (const page of src.pages) {
      try {
        const res = await fetch(page.fetchUrl, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(25000) });
        if (!res.ok) {
          console.log(`  SKIP ${res.status} ${page.fetchUrl}`);
          continue;
        }
        const body = await res.text();
        let blocks: Block[];
        if (page.format === 'markdown') {
          if (body.trim().startsWith('<')) {
            console.log(`  SKIP (html at md endpoint) ${page.fetchUrl}`);
            continue;
          }
          blocks = markdownToBlocks(body, page.title);
        } else {
          blocks = extractBlocks(body);
        }
        const chunks = chunkBlocks(blocks, page.title);
        for (const c of chunks) {
          allChunks.push({ sourceSlug: src.slug, url: page.url, ...c });
        }
        console.log(`  ok ${res.status}  ${String(chunks.length).padStart(4)} chunks  ${page.title}`);
      } catch (e: any) {
        console.log(`  ERR ${page.fetchUrl} (${e.message})`);
      }
    }
  }

  console.log(`\nTotal chunks: ${allChunks.length}`);
  if (allChunks.length === 0) throw new Error('No chunks ingested');

  await prisma.docChunk.deleteMany({});

  const sourceIdCache: Record<string, string> = {};
  for (const slug of SOURCES.map((s) => s.slug)) {
    const s = await prisma.source.findUnique({ where: { slug } });
    if (s) sourceIdCache[slug] = s.id;
  }

  const BATCH = 50;
  for (let i = 0; i < allChunks.length; i += BATCH) {
    const batch = allChunks.slice(i, i + BATCH);
    const vectors = await embedBatch(
      extractor,
      batch.map((c) => `${c.title} — ${c.section}\n${c.content.slice(0, 1200)}`)
    );
    await prisma.$transaction(
      batch.map((c, j) =>
        prisma.docChunk.create({
          data: {
            sourceId: sourceIdCache[c.sourceSlug]!,
            url: c.url,
            title: c.title,
            section: c.section,
            chunkIndex: i + j,
            content: c.content,
            tokens: Math.ceil(c.content.length / 4),
            embedding: JSON.stringify(vectors[j]),
          },
        })
      )
    );
    process.stdout.write(`  embedded+stored ${Math.min(i + BATCH, allChunks.length)}/${allChunks.length}\r`);
  }
  console.log('');

  const counts = await prisma.docChunk.groupBy({ by: ['sourceId'], _count: true });
  const sources = await prisma.source.findMany();
  for (const s of sources) {
    const n = counts.find((c) => c.sourceId === s.id)?._count ?? 0;
    console.log(`  ${s.name}: ${n} chunks`);
  }
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('INGEST FAILED:', e);
  await prisma.$disconnect();
  process.exit(1);
});
