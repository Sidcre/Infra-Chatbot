'use client';

import { useState } from 'react';
import { ChevronDown, FileText, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Citation {
  index: number;
  chunkId: string;
  sourceName: string;
  sourceSlug: string;
  url: string;
  title: string;
  section: string;
  snippet: string;
  score: number;
  vectorScore: number;
  keywordScore: number;
}

const SOURCE_STYLE: Record<string, { icon: string; classes: string }> = {
  nginx: { icon: 'N', classes: 'border-amber-500/40 text-amber-300 bg-amber-500/10' },
  docker: { icon: 'D', classes: 'border-sky-400/40 text-sky-300 bg-sky-400/10' },
  linux: { icon: 'L', classes: 'border-zinc-400/40 text-zinc-300 bg-zinc-400/10' },
  cloudflare: { icon: 'C', classes: 'border-orange-400/40 text-orange-300 bg-orange-400/10' },
};

function SourceBadge({ slug, size = 'sm' }: { slug: string; size?: 'sm' | 'xs' }) {
  const style = SOURCE_STYLE[slug] ?? {
    icon: slug[0]?.toUpperCase() ?? '?',
    classes: 'border-zinc-500/40 text-zinc-300 bg-zinc-500/10',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded border font-mono font-bold',
        style.classes,
        size === 'xs' ? 'h-4 w-4 text-[9px]' : 'h-5 w-5 text-[11px]'
      )}
      aria-hidden="true"
    >
      {style.icon}
    </span>
  );
}

/** Citation chips + expandable evidence list rendered under each answer. */
export function Citations({ citations }: { citations: Citation[] }) {
  const [open, setOpen] = useState(false);
  if (!citations.length) return null;

  return (
    <div className="mt-4 border-t border-zinc-800 pt-3">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 text-left text-xs text-zinc-400 transition-colors hover:text-zinc-200"
        aria-expanded={open}
      >
        <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" aria-hidden="true" />
        <span className="font-medium">
          Retrieved context — {citations.length} source{citations.length > 1 ? 's' : ''}
        </span>
        <ChevronDown
          className={cn('ml-auto h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {citations.map((c) => (
          <span
            key={c.chunkId}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
          >
            <SourceBadge slug={c.sourceSlug} size="xs" />
            {c.index}
          </span>
        ))}
      </div>

      {open && (
        <ul className="mt-3 space-y-2">
          {citations.map((c) => (
            <li
              key={c.chunkId}
              className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5"
            >
              <div className="flex items-center gap-2">
                <SourceBadge slug={c.sourceSlug} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-zinc-200">
                    <span className="font-mono text-emerald-400">[{c.index}]</span> {c.sourceName}
                  </p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {c.title}
                    {c.section && c.section !== c.title ? ` — ${c.section}` : ''}
                  </p>
                </div>
                <span
                  className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-400"
                  title={`vector ${c.vectorScore}, keyword ${c.keywordScore}`}
                >
                  {c.score.toFixed(2)}
                </span>
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-zinc-500 transition-colors hover:text-emerald-300"
                  aria-label={`Open source ${c.index}: ${c.sourceName}`}
                  title="View original page"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-2 line-clamp-3 rounded bg-zinc-950/70 p-2 font-mono text-[11px] leading-relaxed text-zinc-400">
                {c.snippet}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { SourceBadge };
