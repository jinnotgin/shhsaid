/**
 * Find and replace over transcript lines. Matching is on each line's spoken
 * text only (never speaker names), and struck-through deleted lines are
 * skipped.
 */

/**
 * @typedef {{ segmentId: string, start: number, end: number }} TranscriptMatch
 * @typedef {{ matchCase?: boolean, wholeWord?: boolean }} FindOptions
 */

const WORD_CHAR = "[\\p{L}\\p{N}_]";

/**
 * @param {string} query
 * @param {FindOptions} options
 * @returns {RegExp | null}
 */
function buildPattern(query, { matchCase = false, wholeWord = false } = {}) {
  if (!query || !query.trim()) return null;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const source = wholeWord
    ? `(?<!${WORD_CHAR})${escaped}(?!${WORD_CHAR})`
    : escaped;
  return new RegExp(source, matchCase ? "gu" : "giu");
}

/**
 * @param {Array<{ id: string, text?: string, deleted?: boolean }>} segments
 * @param {string} query
 * @param {FindOptions} [options]
 * @returns {TranscriptMatch[]}
 */
export function findMatches(segments, query, options = {}) {
  const pattern = buildPattern(query, options);
  if (!pattern) return [];
  /** @type {TranscriptMatch[]} */
  const matches = [];
  for (const segment of segments) {
    if (segment.deleted) continue;
    const text = `${segment.text ?? ""}`;
    for (const match of text.matchAll(pattern)) {
      if (!match[0].length) continue;
      matches.push({
        segmentId: segment.id,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }
  return matches;
}

/**
 * Replace non-overlapping ranges of `text` with `replacement`.
 * @param {string} text
 * @param {Array<{ start: number, end: number }>} ranges
 * @param {string} replacement
 * @returns {string}
 */
export function replaceRanges(text, ranges, replacement) {
  const sorted = [...ranges].sort((a, b) => b.start - a.start);
  let result = text;
  for (const { start, end } of sorted) {
    result = result.slice(0, start) + replacement + result.slice(end);
  }
  return result;
}

/**
 * Split `text` into plain and matched parts for rendering highlights.
 * @param {string} text
 * @param {Array<{ start: number, end: number, index: number }>} ranges in order
 * @returns {Array<{ text: string, matchIndex: number | null }>}
 */
export function splitByRanges(text, ranges) {
  /** @type {Array<{ text: string, matchIndex: number | null }>} */
  const parts = [];
  let cursor = 0;
  for (const { start, end, index } of ranges) {
    if (start > cursor)
      parts.push({ text: text.slice(cursor, start), matchIndex: null });
    parts.push({ text: text.slice(start, end), matchIndex: index });
    cursor = end;
  }
  if (cursor < text.length)
    parts.push({ text: text.slice(cursor), matchIndex: null });
  return parts;
}
