export type FormattedNode =
  | { type: 'text'; value: string }
  | { type: 'br' }
  | {
      type: 'element';
      tag: 'u' | 'b' | 'i' | 's' | 'sup' | 'sub' | 'mark' | 'code';
      children: FormattedNode[];
    };

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: '\u00A0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  rarr: '→',
  larr: '←',
  harr: '↔',
  uarr: '↑',
  darr: '↓',
  ne: '≠',
  le: '≤',
  ge: '≥',
  approx: '≈',
  infin: '∞',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  Delta: 'Δ',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  sigma: 'σ',
  Sigma: 'Σ',
  omega: 'ω',
  Omega: 'Ω',
  micro: 'µ',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&([a-zA-Z0-9#]+);/g, (full, entity: string) => {
    if (NAMED_ENTITIES[entity] !== undefined) {
      return NAMED_ENTITIES[entity];
    }
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
    } else if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
    }
    return full;
  });
}

type FormatTag = 'u' | 'b' | 'i' | 's' | 'sup' | 'sub' | 'mark' | 'code';

function mapHtmlTagName(rawTag: string, attrs: string): FormatTag | null {
  const tag = rawTag.toLowerCase();
  if (tag === 'u' || tag === 'ins') return 'u';
  if (tag === 'b' || tag === 'strong') return 'b';
  if (tag === 'i' || tag === 'em') return 'i';
  if (tag === 's' || tag === 'del' || tag === 'strike') return 's';
  if (tag === 'sup') return 'sup';
  if (tag === 'sub') return 'sub';
  if (tag === 'mark') return 'mark';
  if (tag === 'code') return 'code';
  if (tag === 'span') {
    const lowerAttrs = attrs.toLowerCase();
    if (/text-decoration\s*:[^;"']*underline|\bunderline\b/.test(lowerAttrs)) return 'u';
    if (/font-weight\s*:\s*(bold|[6-9]00)|\bfont-bold\b/.test(lowerAttrs)) return 'b';
    if (/font-style\s*:\s*italic|\bitalic\b/.test(lowerAttrs)) return 'i';
    if (/text-decoration\s*:[^;"']*line-through|\bline-through\b/.test(lowerAttrs)) return 's';
  }
  return null;
}

function findClosingHtmlTag(input: string, startPos: number, rawOpenTag: string): {
  contentEnd: number;
  afterClose: number;
} | null {
  const openTagLower = rawOpenTag.toLowerCase();
  const equivalentOpeners = new Set<string>([openTagLower]);
  if (openTagLower === 'b' || openTagLower === 'strong') {
    equivalentOpeners.add('b');
    equivalentOpeners.add('strong');
  } else if (openTagLower === 'i' || openTagLower === 'em') {
    equivalentOpeners.add('i');
    equivalentOpeners.add('em');
  } else if (openTagLower === 'u' || openTagLower === 'ins') {
    equivalentOpeners.add('u');
    equivalentOpeners.add('ins');
  } else if (openTagLower === 's' || openTagLower === 'del' || openTagLower === 'strike') {
    equivalentOpeners.add('s');
    equivalentOpeners.add('del');
    equivalentOpeners.add('strike');
  }

  let depth = 1;
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?:\s+[^<>]*)?\s*>/g;
  tagRegex.lastIndex = startPos;

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(input)) !== null) {
    const isClose = match[1] === '/';
    const name = match[2].toLowerCase();
    if (!equivalentOpeners.has(name)) continue;

    if (isClose) {
      depth -= 1;
      if (depth === 0) {
        return {
          contentEnd: match.index,
          afterClose: match.index + match[0].length,
        };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function pushText(nodes: FormattedNode[], text: string) {
  if (!text) return;
  const parts = text.split(/\r?\n/);
  parts.forEach((part, idx) => {
    if (part) {
      const decoded = decodeHtmlEntities(part);
      const prev = nodes[nodes.length - 1];
      if (prev && prev.type === 'text') {
        prev.value += decoded;
      } else {
        nodes.push({ type: 'text', value: decoded });
      }
    }
    if (idx < parts.length - 1) {
      nodes.push({ type: 'br' });
    }
  });
}

function findMatchingDelimiter(input: string, start: number, delim: string): number {
  let idx = start;
  while (idx < input.length) {
    const found = input.indexOf(delim, idx);
    if (found === -1) return -1;
    if (delim === '__') {
      // Must be exact double-underscore close (not ___ blanks)
      const prevChar = found > 0 ? input[found - 1] : '';
      const nextChar = found + 2 < input.length ? input[found + 2] : '';
      if (prevChar === '_' || nextChar === '_') {
        idx = found + 1;
        continue;
      }
    }
    if (delim === '**') {
      const nextChar = found + 2 < input.length ? input[found + 2] : '';
      if (nextChar === '*') {
        idx = found + 1;
        continue;
      }
    }
    if (found > start) {
      return found;
    }
    idx = found + delim.length;
  }
  return -1;
}

export function parseFormattedText(input: string, depth = 0): FormattedNode[] {
  if (!input) return [];
  if (depth > 8) {
    const out: FormattedNode[] = [];
    pushText(out, input);
    return out;
  }

  const nodes: FormattedNode[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // 1. HTML tags (<br>, <u>, <b>, <i>, <sup>, <sub>, <mark>, <code>, <ins>, <del>, <span ...>, <p>)
    if (ch === '<') {
      const brMatch = input.slice(i).match(/^<br\s*\/?>/i);
      if (brMatch) {
        nodes.push({ type: 'br' });
        i += brMatch[0].length;
        continue;
      }

      const openMatch = input.slice(i).match(/^<([a-zA-Z][a-zA-Z0-9]*)(\s+[^<>]*)?>/);
      if (openMatch) {
        const rawTag = openMatch[1];
        const attrs = openMatch[2] || '';
        const mapped = mapHtmlTagName(rawTag, attrs);
        if (mapped) {
          const closeInfo = findClosingHtmlTag(input, i + openMatch[0].length, rawTag);
          if (closeInfo) {
            const inner = input.slice(i + openMatch[0].length, closeInfo.contentEnd);
            nodes.push({
              type: 'element',
              tag: mapped,
              children: parseFormattedText(inner, depth + 1),
            });
            i = closeInfo.afterClose;
            continue;
          }
        } else if (rawTag.toLowerCase() === 'p' || rawTag.toLowerCase() === 'div') {
          const closeInfo = findClosingHtmlTag(input, i + openMatch[0].length, rawTag);
          if (closeInfo) {
            const inner = input.slice(i + openMatch[0].length, closeInfo.contentEnd);
            if (nodes.length > 0 && nodes[nodes.length - 1].type !== 'br') {
              nodes.push({ type: 'br' });
            }
            nodes.push(...parseFormattedText(inner, depth + 1));
            i = closeInfo.afterClose;
            if (i < input.length && nodes[nodes.length - 1]?.type !== 'br') {
              nodes.push({ type: 'br' });
            }
            continue;
          }
        }
      }
    }

    // 2. Markdown double-underscore underline: __text__ (ignores blanks like _____ of 3+ underscores)
    if (ch === '_' && input[i + 1] === '_') {
      const prevChar = i > 0 ? input[i - 1] : '';
      const afterTwo = input[i + 2] ?? '';
      if (prevChar !== '_' && afterTwo !== '_' && afterTwo && !/\s/.test(afterTwo)) {
        const closeIdx = findMatchingDelimiter(input, i + 2, '__');
        if (closeIdx !== -1 && !/\s/.test(input[closeIdx - 1] ?? '')) {
          const inner = input.slice(i + 2, closeIdx);
          if (!inner.includes('\n')) {
            nodes.push({
              type: 'element',
              tag: 'u',
              children: parseFormattedText(inner, depth + 1),
            });
            i = closeIdx + 2;
            continue;
          }
        }
      }
    }

    // 3. Markdown double-asterisk bold: **text**
    if (ch === '*' && input[i + 1] === '*') {
      const afterTwo = input[i + 2] ?? '';
      if (afterTwo !== '*' && afterTwo && !/\s/.test(afterTwo)) {
        const closeIdx = findMatchingDelimiter(input, i + 2, '**');
        if (closeIdx !== -1 && !/\s/.test(input[closeIdx - 1] ?? '')) {
          const inner = input.slice(i + 2, closeIdx);
          if (!inner.includes('\n')) {
            nodes.push({
              type: 'element',
              tag: 'b',
              children: parseFormattedText(inner, depth + 1),
            });
            i = closeIdx + 2;
            continue;
          }
        }
      }
    }

    // 4. Markdown strikethrough: ~~text~~
    if (ch === '~' && input[i + 1] === '~') {
      const afterTwo = input[i + 2] ?? '';
      if (afterTwo && !/\s/.test(afterTwo)) {
        const closeIdx = findMatchingDelimiter(input, i + 2, '~~');
        if (closeIdx !== -1 && !/\s/.test(input[closeIdx - 1] ?? '')) {
          const inner = input.slice(i + 2, closeIdx);
          if (!inner.includes('\n')) {
            nodes.push({
              type: 'element',
              tag: 's',
              children: parseFormattedText(inner, depth + 1),
            });
            i = closeIdx + 2;
            continue;
          }
        }
      }
    }

    // 5. Markdown inline code: `text`
    if (ch === '`') {
      const closeIdx = input.indexOf('`', i + 1);
      if (closeIdx !== -1 && closeIdx > i + 1) {
        const inner = input.slice(i + 1, closeIdx);
        if (!inner.includes('\n')) {
          nodes.push({
            type: 'element',
            tag: 'code',
            children: [{ type: 'text', value: decodeHtmlEntities(inner) }],
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // 6. Single-asterisk italic: *text* (only when non-space inside markers to avoid multiplying 2 * 3 * 4)
    if (ch === '*' && input[i + 1] !== '*') {
      const afterOne = input[i + 1] ?? '';
      if (afterOne && !/\s/.test(afterOne)) {
        let search = i + 1;
        let closeIdx = -1;
        while (search < input.length) {
          const idx = input.indexOf('*', search);
          if (idx === -1) break;
          if (input[idx + 1] !== '*' && input[idx - 1] !== '*' && !/\s/.test(input[idx - 1] ?? '')) {
            closeIdx = idx;
            break;
          }
          search = idx + 1;
        }
        if (closeIdx !== -1) {
          const inner = input.slice(i + 1, closeIdx);
          if (!inner.includes('\n')) {
            nodes.push({
              type: 'element',
              tag: 'i',
              children: parseFormattedText(inner, depth + 1),
            });
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    // Fallback: consume normal character
    pushText(nodes, ch);
    i += 1;
  }

  return nodes;
}
