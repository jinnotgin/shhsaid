/**
 * Whether the transcript should scroll to centre the line playback just moved
 * into. It follows only while the reader is watching the playing line: once
 * they scroll it out of view, playback no longer pulls them back. A line the
 * reader just clicked stays where it is (`skipId`); following resumes from
 * the line after it. A next line still in the top half of the view is left
 * where it is (`needsCentring`), so reading moves down the page until it
 * passes the middle.
 *
 * @param {{
 *   previousId: string | null,
 *   nextId: string | null,
 *   skipId?: string | null,
 *   isInView: (segmentId: string) => boolean,
 *   needsCentring: (segmentId: string) => boolean,
 * }} options
 */
export function shouldFollowPlayback({
  previousId,
  nextId,
  skipId = null,
  isInView,
  needsCentring,
}) {
  if (!nextId || nextId === skipId) return false;
  return isInView(previousId ?? nextId) && needsCentring(nextId);
}

/**
 * Whether a row needs scrolling to the middle: it starts below the middle of
 * the view, or sits entirely above it.
 *
 * @param {{ top: number, bottom: number }} rect
 * @param {{ top: number, bottom: number }} viewport
 */
export function needsCentring(rect, viewport) {
  const middle = (viewport.top + viewport.bottom) / 2;
  return rect.top > middle || rect.bottom <= viewport.top;
}

/**
 * @param {{ top: number, bottom: number }} rect
 * @param {{ top: number, bottom: number }} viewport
 */
export function isRectInView(rect, viewport) {
  return rect.bottom > viewport.top && rect.top < viewport.bottom;
}
