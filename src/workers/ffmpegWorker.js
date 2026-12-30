/**
 * FFmpeg WASM worker for bounded transcription preparation and WebM/Opus
 * review proxies.
 */

import { FFmpeg, FFFSType } from "@ffmpeg/ffmpeg";
import {
  createFfmpegLogTail,
  parseInputProbeLog,
  runFfmpegStep,
} from "@/features/transcription/lib/ffmpegRun.js";

/** @type {FFmpeg | null} */
let ffmpeg = null;
let cancelled = false;
let mountedInputPath = null;
const INPUT_MOUNT = "/mounted-input";
const logTail = createFfmpegLogTail();
const workerScope =
  /** @type {{ postMessage: (message: unknown, transfer?: Transferable[]) => void, onmessage: ((ev: MessageEvent) => unknown) | null }} */ (
    self
  );

async function initFFmpeg() {
  if (ffmpeg) return;
  ffmpeg = new FFmpeg();
  ffmpeg.on("log", ({ message }) => logTail.push(message));
  await ffmpeg.load({
    coreURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js",
    wasmURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm",
  });
}

/** @param {File} file @param {number | null} durationHint */
async function openFile(file, durationHint) {
  await initFFmpeg();
  await closeFile();
  try {
    await ffmpeg.createDir(INPUT_MOUNT);
  } catch {
    // The directory can survive an unmount in the same worker session.
  }
  try {
    await ffmpeg.mount(FFFSType.WORKERFS, { files: [file] }, INPUT_MOUNT);
  } catch (error) {
    throw new Error(
      `Could not open the source file for decoding (${errorMessage(error)})`,
    );
  }
  mountedInputPath = `${INPUT_MOUNT}/${file.name}`;
  const probe = await probeInput(mountedInputPath);
  const hintedDuration = Number(durationHint);
  const duration =
    Number.isFinite(hintedDuration) && hintedDuration > 0
      ? hintedDuration
      : probe.duration;
  if (!duration) throw new Error("Unable to determine media duration");
  return { duration };
}

async function closeFile() {
  if (!ffmpeg || !mountedInputPath) return;
  try {
    await ffmpeg.unmount(INPUT_MOUNT);
  } catch {
    // Worker termination remains the deterministic cleanup fallback.
  }
  mountedInputPath = null;
}

/**
 * List the input's streams with `ffmpeg -i`, failing fast, before any window
 * is decoded, when FFmpeg cannot open the file or it has no audio track (for
 * example a silent screen recording).
 * @param {string} inputPath
 */
async function probeInput(inputPath) {
  /** @type {string[]} */
  const lines = [];
  /** @param {{ message: string }} event */
  const collect = ({ message }) => lines.push(String(message ?? ""));
  ffmpeg.on("log", collect);
  try {
    // Exits non-zero by design: no output file is named.
    await ffmpeg.exec(["-hide_banner", "-i", inputPath]);
  } finally {
    ffmpeg.off("log", collect);
  }
  const probe = parseInputProbeLog(lines);
  if (!probe.readable) {
    const detail = lines
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(-3)
      .join(" | ");
    throw new Error(
      `Input probe failed (FFmpeg could not open the file)${detail ? `: ${detail}` : ""}`,
    );
  }
  if (!probe.hasAudio) {
    throw new Error("NO_AUDIO_TRACK: the file contains no audio stream");
  }
  return probe;
}

async function prepareWindow({ start, duration, windowIndex }) {
  if (!mountedInputPath) throw new Error("No media file is mounted");
  cancelled = false;
  const outputName = `pcm-window-${windowIndex}.f32`;
  try {
    await runFfmpegStep("Audio decode", logTail, () =>
      ffmpeg.exec([
        "-ss",
        String(Math.max(0, Number(start) || 0)),
        "-i",
        mountedInputPath,
        "-t",
        String(Math.max(0, Number(duration) || 0)),
        "-vn",
        "-acodec",
        "pcm_f32le",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-f",
        "f32le",
        outputName,
      ]),
    );
    if (cancelled) throw new DOMException("Aborted", "AbortError");
    return {
      pcmData: await readArrayBuffer(outputName, "Audio decode"),
    };
  } finally {
    await deleteFileIfPresent(outputName);
  }
}

async function prepareWindowWithProxy(payload) {
  const prepared = await prepareWindow(payload);
  if (!mountedInputPath) throw new Error("No media file is mounted");
  const outputName = `proxy-part-${payload.windowIndex}.webm`;
  try {
    await runFfmpegStep("Review proxy encode", logTail, () =>
      ffmpeg.exec([
        "-ss",
        String(Math.max(0, Number(payload.commitStart) || 0)),
        "-i",
        mountedInputPath,
        "-t",
        String(Math.max(0, Number(payload.commitDuration) || 0)),
        "-vn",
        "-map_metadata",
        "-1",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-codec:a",
        "libopus",
        "-b:a",
        "64k",
        "-vbr",
        "on",
        "-f",
        "webm",
        outputName,
      ]),
    );
    if (cancelled) throw new DOMException("Aborted", "AbortError");
    return {
      ...prepared,
      proxyData: await readArrayBuffer(outputName, "Review proxy encode"),
      mimeType: "audio/webm;codecs=opus",
    };
  } finally {
    await deleteFileIfPresent(outputName);
  }
}

/**
 * Read an FFmpeg output file, replacing the opaque Emscripten "FS error"
 * with the stage that failed to produce it.
 * @param {string} name
 * @param {string} stage
 * @param {"utf8" | "binary"} [encoding]
 */
async function readOutput(name, stage, encoding = "binary") {
  try {
    return await ffmpeg.readFile(name, encoding);
  } catch {
    const detail = logTail.lines().slice(-3).join(" | ");
    throw new Error(
      `${stage} produced no output${detail ? `: ${detail}` : ""}`,
    );
  }
}

/** @param {string} name @param {string} stage */
async function readArrayBuffer(name, stage) {
  const outputData = await readOutput(name, stage);
  const bytes =
    typeof outputData === "string"
      ? new TextEncoder().encode(outputData)
      : outputData;
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice().buffer;
}

/** @param {string} name */
async function deleteFileIfPresent(name) {
  try {
    await ffmpeg?.deleteFile(name);
  } catch {
    // Ignore absent temporary output.
  }
}

workerScope.onmessage = async (event) => {
  const { type, payload, requestId } = event.data;
  try {
    switch (type) {
      case "open-file": {
        const result = await openFile(payload.file, payload.duration);
        workerScope.postMessage({
          type: "file-opened",
          requestId,
          payload: result,
        });
        break;
      }
      case "prepare-window": {
        const result = await prepareWindow(payload);
        workerScope.postMessage(
          { type: "window-complete", requestId, payload: result },
          [result.pcmData],
        );
        break;
      }
      case "prepare-window-with-proxy": {
        const result = await prepareWindowWithProxy(payload);
        workerScope.postMessage(
          { type: "window-proxy-complete", requestId, payload: result },
          [result.pcmData, result.proxyData],
        );
        break;
      }
      case "close-file":
        await closeFile();
        workerScope.postMessage({
          type: "file-closed",
          requestId,
          payload: {},
        });
        break;
      case "init":
        await initFFmpeg();
        workerScope.postMessage({ type: "ready" });
        break;
      case "cancel":
        cancelled = true;
        break;
    }
  } catch (error) {
    if (cancelled) return;
    workerScope.postMessage({
      type: "error",
      requestId,
      payload: {
        code: errorCodeFor(type),
        message: errorMessage(error),
      },
    });
  }
};

function errorCodeFor(type) {
  if (type === "open-file") return "FFMPEG_OPEN_FAILED";
  if (type === "prepare-window-with-proxy") return "FFMPEG_PROXY_FAILED";
  if (type === "prepare-window") return "FFMPEG_WINDOW_FAILED";
  if (type === "init") return "FFMPEG_INIT_FAILED";
  return "FFMPEG_FAILED";
}

/** @param {unknown} error */
function errorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown FFmpeg error";
  }
}
