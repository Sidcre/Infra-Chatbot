// Rewrite of HTML extraction: root-first, scoped boilerplate removal, no nesting duplication
import * as cheerio from 'cheerio';
import { readFileSync } from 'fs';

export interface Block {
  kind: 'heading' | 'content';
  text: string;
}

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'legend', 'summary']);
const CONTENT_TAGS = new Set(['p', 'li', 'dd', 'dt', 'pre', 'blockquote', 'td', 'th']);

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

export function extractBlocks(html: string): Block[] {
  const $ = cheerio.load(html);
  // Remove non-content chrome globally
  $('script, style, noscript, iframe, svg, form, button, input, select, textarea, link, meta, img').remove();

  // Choose the content root: the main/article with the most text, else body
  let root: cheerio.Cheerio<any> = $('body');
  let bestLen = cleanText(root.text() ?? '').length;
  for (const sel of ['main', 'article', '[role="main"]']) {
    for (const el of $(sel).toArray()) {
      const len = cleanText($(el).text() ?? '').length;
      if (len > bestLen) {
        bestLen = len;
        root = $(el);
      }
    }
  }

  // Remove boilerplate WITHIN the root only (never the root itself)
  root.find('nav, header, footer, aside').remove();
  root.find('[class*="nav" i], [class*="sidebar" i], [class*="breadcrumb" i], [class*="cookie" i], [class*="toc" i], [role="navigation"], [role="banner"], [role="contentinfo"]').remove();

  // Single document-order pass over descendants; collect outermost content
  // elements (skip element if any ancestor is already collected) to avoid
  // duplicated text from nesting (li > p, td > p ...).
  const blocks: Block[] = [];
  const isCollected = new Set<unknown>();
  root.find('*').each((_i, el) => {
    const tag = (el as any).tagName ?? (el as any).name ?? '';
    const t = String(tag).toLowerCase();
    const node = $(el);
    if (HEADING_TAGS.has(t)) {
      const text = cleanText(node.text() ?? '').replace(/\s*top\s*$/i, '').trim();
      if (text && text.length <= 200) blocks.push({ kind: 'heading', text });
      return;
    }
    if (CONTENT_TAGS.has(t)) {
      // definition-list terms (nginx directives, man-page options) make great
      // section labels when short
      if (t === 'dt') {
        const text = cleanText(node.text() ?? '').replace(/\s*top\s*$/i, '').trim();
        if (text.length > 0 && text.length <= 120) {
          blocks.push({ kind: 'heading', text });
          return;
        }
      }
      // skip if an ancestor will also be collected
      let dup = false;
      let p: any = (el as any).parent;
      while (p && p.type !== 'root' && p.name) {
        if (CONTENT_TAGS.has(String(p.name).toLowerCase())) {
          dup = true;
          break;
        }
        p = p.parent;
      }
      if (dup) return;
      const text = cleanText(node.text() ?? '');
      if (text.length >= 25) {
        isCollected.add(el);
        blocks.push({ kind: 'content', text });
      }
    }
  });
  return blocks;
}

// --- debug main ---
if (process.argv[1]?.includes('extract')) {
  for (const f of process.argv.slice(2)) {
    const html = readFileSync(f, 'utf-8');
    const blocks = extractBlocks(html);
    const total = blocks.reduce((s, b) => s + b.text.length, 0);
    console.log(`${f}: ${blocks.length} blocks, ${total} chars`);
    for (const b of blocks.slice(0, 6)) {
      console.log(`  [${b.kind}] ${b.text.slice(0, 90)}`);
    }
  }
}
