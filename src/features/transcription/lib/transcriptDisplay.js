import { splitTextIntoWords } from "./wordText.js";
export function formatDuration(seconds) {
  if (!seconds) return "";
  const safeSeconds = Math.max(0, seconds);
  const h = Math.floor(safeSeconds / 3600);
  const m = Math.floor((safeSeconds % 3600) / 60);
  const s = Math.floor(safeSeconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function normalizeDisplayedWord(text) {
  return `${text || ""}`.replace(/\s+/g, " ").trim();
}

export function segmentWords(segment) {
  if (Array.isArray(segment.words) && segment.words.length > 0) {
    return segment.words.map((word) => ({
      ...word,
      text: normalizeDisplayedWord(word.text),
    }));
  }
  // Spread untimed words
  // across the line for layout. Estimated words never highlight.
  const words = splitTextIntoWords(segment.text);
  if (!words.length) return [];
  const duration = Math.max(0.01, segment.end - segment.start);
  const step = duration / words.length;
  return words.map((word, index) => ({
    text: word,
    start: segment.start + index * step,
    end: segment.start + (index + 1) * step,
    estimated: true,
  }));
}
