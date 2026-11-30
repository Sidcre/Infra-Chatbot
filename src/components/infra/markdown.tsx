'use client';

import ReactMarkdown from 'react-markdown';
import { cn } from '@/lib/utils';

/** Rendered markdown for assistant answers, styled for the dark ops theme. */
export function Markdown({ content, className }: { content: string; className?: string }) {
  return (
    <div className={cn('text-sm leading-relaxed text-zinc-100', className)}>
      <ReactMarkdown
        components={{
          h1: ({ children }) => (
            <h1 className="mt-5 mb-2 text-base font-semibold text-zinc-50">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-5 mb-2 text-base font-semibold text-emerald-300">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-4 mb-1.5 text-sm font-semibold text-zinc-50">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-3 mb-1 text-sm font-semibold text-zinc-200">{children}</h4>
          ),
          p: ({ children }) => <p className="mb-3 mt-1 last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-3 mt-1 list-disc space-y-1.5 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-3 mt-1 list-decimal space-y-1.5 pl-5">{children}</ol>
          ),
          li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-zinc-50">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-zinc-300">{children}</em>,
          code: ({ className, children, ...props }) => {
            const isBlock = className?.includes('language-');
            if (isBlock) {
              return (
                <code className="block font-mono text-[13px]" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[12.5px] text-emerald-300"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-3 mt-2 overflow-x-auto rounded-md border border-zinc-700/60 bg-zinc-900/90 p-3 font-mono text-[13px] leading-relaxed text-zinc-200">
              {children}
            </pre>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-emerald-300 underline decoration-emerald-500/40 underline-offset-2 hover:text-emerald-200"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-3 mt-2 border-l-2 border-emerald-500/50 pl-3 text-zinc-300">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-zinc-700/60" />,
          table: ({ children }) => (
            <div className="mb-3 mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-zinc-700 px-2 py-1.5 font-semibold text-zinc-200">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-zinc-800 px-2 py-1.5 align-top">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
