/**
 * Pull the most lyrics-like block of text out of an arbitrary web page.
 * Works on raw HTML (no DOM needed) so it can run on the HTML string a WebView posts back.
 */

const DROP_BLOCKS = /<(script|style|noscript|svg|nav|header|footer|aside|form|button|select|iframe|template)\b[\s\S]*?<\/\1>/gi;
const KNOWN_CONTAINERS = [
  /data-lyrics-container="true"/i, // genius
  /class="[^"]*\blyrics?\b[^"]*"/i,
  /id="[^"]*\blyrics?\b[^"]*"/i,
];

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

/** Convert an HTML fragment to text, keeping line structure. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Score a candidate text block: many short lines, little link/UI vocabulary. */
function lyricScore(text: string): number {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 4) return 0;
  const avg = lines.reduce((n, l) => n + l.length, 0) / lines.length;
  const shortness = avg >= 8 && avg <= 70 ? 1 : avg < 8 ? 0.3 : 70 / avg;
  const noise = (text.match(/\b(cookie|sign in|log in|subscribe|privacy|copyright|advert|menu|share|download app)\b/gi) || []).length;
  const unique = new Set(lines.map((l) => l.toLowerCase())).size / lines.length;
  return lines.length * shortness * (0.5 + unique / 2) - noise * 5;
}

/** Find balanced inner HTML of the element that starts at `openIdx`. */
function innerOf(html: string, openIdx: number): string {
  const tagMatch = /^<([a-z0-9]+)/i.exec(html.slice(openIdx));
  if (!tagMatch) return '';
  const tag = tagMatch[1].toLowerCase();
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = openIdx;
  let depth = 0;
  let start = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[1] === '') {
      if (depth === 0) start = re.lastIndex;
      depth++;
    } else {
      depth--;
      if (depth === 0) return html.slice(start, m.index);
    }
  }
  return start >= 0 ? html.slice(start) : '';
}

export function extractLyricsFromHtml(html: string): string {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '').replace(DROP_BLOCKS, '');

  // 1) Known lyrics containers (may be several, e.g. Genius splits verses).
  for (const marker of KNOWN_CONTAINERS) {
    const parts: string[] = [];
    const re = new RegExp(`<[a-z0-9]+[^>]*${marker.source}[^>]*>`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleaned))) parts.push(htmlToText(innerOf(cleaned, m.index)));
    const joined = parts.filter(Boolean).join('\n\n').trim();
    if (lyricScore(joined) > 0) return tidy(joined);
  }

  // 2) Heuristic: best-scoring block element.
  let best = '';
  let bestScore = 0;
  const openRe = /<(div|p|pre|section|article|td)\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = openRe.exec(cleaned))) {
    const inner = innerOf(cleaned, m.index);
    // prefer leaf-ish blocks: skip containers holding many nested blocks
    const nested = (inner.match(/<(div|section|article)\b/gi) || []).length;
    if (nested > 6) continue;
    const text = htmlToText(inner);
    const score = lyricScore(text);
    if (score > bestScore) {
      bestScore = score;
      best = text;
    }
  }
  return tidy(best);
}

function tidy(text: string): string {
  return text
    .split('\n')
    .filter((l) => !/^\s*(\d+\s+)?(embed|you might also like|see .* live|get tickets.*)\s*$/i.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
