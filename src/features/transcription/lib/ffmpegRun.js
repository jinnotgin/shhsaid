/**
 * Helpers that turn silent FFmpeg WASM failures into readable errors.
 * `ffmpeg.exec()` resolves with a non-zero exit code
 * instead of throwing, so callers must check it before reading output files.
 */

const REPORTED_LOG_LINES = 3;

/**
 * Rolling buffer of recent FFmpeg log lines.
 * @param {number} [limit]
 */
export function createFfmpegLogTail(limit = 20) {
  /** @type {string[]} */
  let entries = [];
  return {
    /** @param {string} message */
    push(message) {
      const line = String(message ?? "").trim();
      if (!line) return;
      entries.push(line);
      if (entries.length > limit) entries = entries.slice(-limit);
    },
    lines() {
      return [...entries];
    },
    clear() {
      entries = [];
    },
  };
}

/**
 * Run one FFmpeg command and throw a descriptive error on a non-zero exit.
 * @param {string} stage
 * @param {ReturnType<typeof createFfmpegLogTail>} logTail
 * @param {() => Promise<number>} run
 */
export async function runFfmpegStep(stage, logTail, run) {
  logTail.clear();
  const exitCode = await run();
  if (exitCode === 0) return;
  const detail = logTail.lines().slice(-REPORTED_LOG_LINES).join(" | ");
  const summary = `${stage} failed (FFmpeg exit ${exitCode})`;
  throw new Error(detail ? `${summary}: ${detail}` : summary);
}

const INPUT_HEADER = /^\s*Input #0\b/;
const AUDIO_STREAM = /^\s*Stream #\d+:\d+.*?: Audio:/;
const DURATION = /^\s*Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/;

/**
 * Read the stream listing FFmpeg logs for `ffmpeg -i <input>`. The bundled
 * WASM core has no ffprobe, and that command always exits non-zero because it
 * names no output, so the log is the only answer. An "Input #0" header means
 * the container opened; an unreadable file never prints one.
 * @param {string[]} lines
 * @returns {{ readable: boolean, hasAudio: boolean, duration: number | null }}
 */
export function parseInputProbeLog(lines) {
  let readable = false;
  let hasAudio = false;
  /** @type {number | null} */
  let duration = null;
  for (const line of lines) {
    if (INPUT_HEADER.test(line)) readable = true;
    if (AUDIO_STREAM.test(line)) hasAudio = true;
    const match = duration == null ? DURATION.exec(line) : null;
    if (match) {
      const seconds =
        Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      if (seconds > 0) duration = seconds;
    }
  }
  return { readable, hasAudio: readable && hasAudio, duration };
}
