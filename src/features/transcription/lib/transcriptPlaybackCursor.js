/**
 * @typedef {{ start: number, end: number, estimated?: boolean }} CursorWord
 * @typedef {{ id: string, start: number, end: number, deleted?: boolean, words?: CursorWord[] | null }} CursorSegment
 * @typedef {{ segmentId: string | null, wordIndex: number }} PlaybackCursor
 */

/**
 * First item playing at `time`. Ranges are half-open, so where one ends as
 * the next starts the starting one wins; a closed end is the fallback, so
 * the last instant of the final item still counts.
 *
 * @template {{ start: number, end: number }} T
 * @param {T[]} items
 * @param {number} time
 * @param {(item: T) => boolean} include
 */
function findPlaying(items, time, include) {
  const index = items.findIndex(
    (item) => include(item) && time >= item.start && time < item.end,
  );
  if (index >= 0) return index;
  return items.findIndex(
    (item) => include(item) && time >= item.start && time <= item.end,
  );
}

/**
 * The line and word playing at `time`. Deleted lines are skipped; where lines
 * overlap the earlier one wins. Estimated word timings are guesses, so they
 * never count as playing (`wordIndex` is -1).
 *
 * @param {CursorSegment[]} segments in display order
 * @param {number} time seconds
 * @returns {PlaybackCursor}
 */
export function findPlaybackCursor(segments, time) {
  const segment =
    segments[findPlaying(segments, time, (candidate) => !candidate.deleted)];
  if (!segment) return { segmentId: null, wordIndex: -1 };
  const wordIndex = findPlaying(
    segment.words ?? [],
    time,
    (word) => !word.estimated,
  );
  return { segmentId: segment.id, wordIndex };
}
