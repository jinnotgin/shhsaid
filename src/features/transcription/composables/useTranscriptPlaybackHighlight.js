import { shallowRef, watch } from "vue";
import { findPlaybackCursor } from "@/features/transcription/lib/transcriptPlaybackCursor.js";

/** Attribute the transcript's CSS keys the playing line and word on. */
export const PLAYING_ATTRIBUTE = "data-playing";

/**
 * Highlights the playing line and word by flipping an attribute on just those
 * elements, outside Vue's render. Playback time changes several times a
 * second; reading it in the template re-rendered every word of the
 * transcript on each tick, which made long transcripts lag.
 *
 * Word elements are found inside their row by `data-word-index`.
 *
 * @param {{
 *   time: import('vue').Ref<number>,
 *   segments: import('vue').Ref<import('@/features/transcription/lib/transcriptPlaybackCursor.js').CursorSegment[]>,
 *   getRow: (segmentId: string) => Element | null | undefined,
 * }} options
 */
export function useTranscriptPlaybackHighlight({ time, segments, getRow }) {
  /** Changes only when playback crosses into another line (or none). */
  const activeSegmentId = shallowRef(/** @type {string | null} */ (null));
  /** @type {Element | null} */
  let markedRow = null;
  /** @type {Element | null} */
  let markedWord = null;

  /**
   * @param {Element | null} current
   * @param {Element | null} next
   */
  function move(current, next) {
    if (current === next && (!next || next.isConnected)) return next;
    current?.removeAttribute(PLAYING_ATTRIBUTE);
    next?.setAttribute(PLAYING_ATTRIBUTE, "");
    return next;
  }

  /** Re-apply the marks; cheap and safe to call after any re-render. */
  function repaint() {
    const cursor = findPlaybackCursor(segments.value, time.value);
    activeSegmentId.value = cursor.segmentId;
    const row = (cursor.segmentId && getRow(cursor.segmentId)) || null;
    const word =
      row && cursor.wordIndex >= 0
        ? row.querySelector(`[data-word-index="${cursor.wordIndex}"]`)
        : null;
    markedRow = move(markedRow, row);
    markedWord = move(markedWord, word);
  }

  // After the DOM settles, so a line that just re-rendered is marked again.
  watch([time, segments], repaint, { flush: "post" });

  return { activeSegmentId, repaint };
}
