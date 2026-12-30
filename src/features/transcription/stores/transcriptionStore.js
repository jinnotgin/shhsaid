import { defineStore } from "pinia";
import { replaceRanges } from "@/features/transcription/lib/transcriptFind.js";
import {
  clampLargeGroupSpeakers,
  normalizeTranscriptionLanguage,
  selectTranscriptionEngines,
} from "@/features/transcription/lib/engineSelection.js";
import {
  SYSTEM_DEFAULT_MIC_ID,
  createSystemDefaultMic,
} from "@/features/transcription/composables/useMicrophoneDevices.js";

/**
 * @typedef {'auto' | 'webgpu' | 'wasm'} ExecutionEnv
 * @typedef {'idle' | 'checking-cache' | 'downloading-model' | 'loading-model' | 'downloading-diarization-model' | 'loading-diarization-model' | 'transcoding' | 'vad' | 'transcribing' | 'diarizing' | 'complete' | 'error'} ProcessPhase
 * @typedef {import('@/features/transcription/lib/transcriptionDb').TranscriptSegment} TranscriptSegment
 * @typedef {'group' | 'large'} SpeakerScale
 */

const STORAGE_KEY_ENV = "transcription-env";

export const useTranscriptionStore = defineStore("transcription", {
  state: () => ({
    // --- Settings (persisted to localStorage) ---
    /** @type {ExecutionEnv} */
    executionEnv: parseExecutionEnv(localStorage.getItem(STORAGE_KEY_ENV)),

    // --- Per-recording options (reset for every file and page load) ---
    ...defaultRecordingOptions(),

    // --- Runtime detection ---
    webgpuAvailable: false,
    /** @type {'webgpu' | 'wasm' | null} */
    detectedRuntime: null,
    /** @type {'fp16' | 'int8' | null} */
    detectedModelVersion: null,
    runtimeReason: "",
    /** @type {import('@/features/transcription/lib/hardwareCapabilities').RuntimeAdvisory} */
    runtimeAdvisory: "none",

    // --- File ---
    /** @type {File | null} */
    file: null,
    fileName: "",
    fileSize: 0,
    /** @type {number | null} */
    fileDuration: null,
    /** @type {string | null} */
    audioUrl: null,
    /** @type {number[]} Compact normalized waveform envelope. */
    waveformSamples: [],

    // --- Pipeline ---
    /** @type {ProcessPhase} */
    processPhase: "idle",
    isCancelled: false,

    // --- Live microphone mode ---
    liveMode: false,
    isListening: false,
    isPaused: false,
    micLevel: 0,
    selectedMicId: SYSTEM_DEFAULT_MIC_ID,
    selectedMicLabel: "System default",
    selectedMicAvailable: true,
    availableMics: [createSystemDefaultMic()],
    micInputState: "ready",
    micInputError: null,
    /** @type {number | null} Elapsed seconds since live session started */
    liveElapsed: null,

    // --- Progress (0-100 per phase) ---
    transcriptionProgress: 0,
    diarizationProgress: 0,

    // --- Model state ---
    parakeetCached: false,
    diarizationCached: false,
    parakeetLoadProgress: 0,
    parakeetLoadIndeterminate: false,
    diarizationLoadProgress: 0,

    // --- Results ---
    /** @type {TranscriptSegment[]} */
    segments: [],
    /** @type {Record<string, string>} speakerId → display name */
    speakerNames: {},
    /** @type {Record<string, string>} speakerId → hex color */
    speakerColors: {},
    /** Manually-added speaker ids that may not be referenced by any segment yet. */
    /** @type {string[]} */
    addedSpeakerIds: [],
    /** Lines were edited or deleted by hand; a reprocess would replace them. */
    hasManualEdits: false,
    /**
     * Lines deleted while this transcript is open. They are already gone
     * from `segments` (and the saved record) but stay on screen, struck
     * through, so the delete can be undone until the user leaves.
     * @type {TranscriptSegment[]}
     */
    deletedSegments: [],

    // --- Error ---
    /** @type {{ code: string, message: string, recoverable: boolean } | null} */
    error: null,
  }),

  getters: {
    isProcessing(state) {
      return (
        state.processPhase !== "idle" &&
        state.processPhase !== "complete" &&
        state.processPhase !== "error"
      );
    },

    /** @returns {'webgpu' | 'wasm'} */
    effectiveRuntime(state) {
      if (state.executionEnv === "webgpu") {
        return state.webgpuAvailable ? "webgpu" : "wasm";
      }
      if (state.executionEnv === "wasm") return "wasm";
      return state.webgpuAvailable ? "webgpu" : "wasm";
    },

    /** @returns {import('@/features/transcription/lib/engineSelection').EngineSelection} */
    engineSelection() {
      return selectTranscriptionEngines({
        speakerMode: this.enableDiarization ? this.speakerScale : "solo",
        runtime: this.effectiveRuntime,
        speakerCount: this.speakerCount,
        language: this.transcriptionLanguage,
      });
    },

    /** @returns {TranscriptSegment[]} */
    displaySegments(state) {
      return state.segments.map((seg) => ({
        ...seg,
        speaker: seg.speaker
          ? (state.speakerNames[seg.speaker] ?? seg.speaker)
          : seg.speaker,
      }));
    },

    /**
     * Kept and struck-through lines together, in time order, each flagged
     * with `deleted`.
     * @returns {Array<TranscriptSegment & { deleted: boolean }>}
     */
    segmentsWithDeleted(state) {
      const kept = state.segments.map((segment) => ({
        ...segment,
        deleted: false,
      }));
      if (!state.deletedSegments.length) return kept;
      const merged = [...kept];
      for (const segment of state.deletedSegments) {
        const at = merged.findIndex(
          (existing) => existing.start > segment.start,
        );
        merged.splice(at === -1 ? merged.length : at, 0, {
          ...segment,
          deleted: true,
        });
      }
      return merged;
    },

    /**
     * Canonical list of speaker ids (from segments + manually added),
     * preserving insertion order.
     * @returns {string[]}
     */
    speakerList(state) {
      /** @type {string[]} */
      const ids = [];
      const seen = new Set();
      for (const segment of state.segments) {
        if (segment.speaker && !seen.has(segment.speaker)) {
          seen.add(segment.speaker);
          ids.push(segment.speaker);
        }
      }
      for (const id of state.addedSpeakerIds) {
        if (!seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      }
      return ids;
    },
  },

  actions: {
    /**
     * @param {File} file
     */
    setFile(file) {
      this.file = file;
      this.fileName = file.name;
      this.fileSize = file.size;
      this.fileDuration = null;
      Object.assign(this, defaultRecordingOptions());
      this.error = null;
      this.segments = [];
      this.speakerNames = {};
      this.speakerColors = {};
      this.addedSpeakerIds = [];
      this.hasManualEdits = false;
      this.processPhase = "idle";
      this.deletedSegments = [];
      this.waveformSamples = [];
    },

    clearFile() {
      if (this.audioUrl) {
        URL.revokeObjectURL(this.audioUrl);
      }
      this.file = null;
      this.fileName = "";
      this.fileSize = 0;
      this.fileDuration = null;
      this.audioUrl = null;
      this.waveformSamples = [];
      this.segments = [];
      this.speakerNames = {};
      this.speakerColors = {};
      this.addedSpeakerIds = [];
      this.hasManualEdits = false;
      this.deletedSegments = [];
      this.clearLiveState();
      this.clearProcessingState();
    },

    clearProcessingState() {
      this.processPhase = "idle";
      this.isCancelled = false;
      this.transcriptionProgress = 0;
      this.diarizationProgress = 0;
      this.error = null;
    },

    /**
     * @param {'transcription' | 'diarization'} phase
     * @param {number} value 0-100
     */
    updateProgress(phase, value) {
      const key = `${phase}Progress`;
      if (key in this) {
        this[key] = value;
      }
    },

    /**
     * @param {import('@/features/transcription/lib/hardwareCapabilities').HardwareCapability} capability
     */
    setHardwareCapability(capability) {
      this.webgpuAvailable = capability.backend === "webgpu";
      this.detectedRuntime = capability.backend;
      this.detectedModelVersion = capability.version;
      this.runtimeReason = capability.reason;
      this.runtimeAdvisory = capability.advisory;
    },

    /** @param {TranscriptSegment[]} segs */
    setSegments(segs) {
      this.segments = segs;
    },

    /** @param {string} speakerId @param {string} newName */
    renameSpeaker(speakerId, newName) {
      this.speakerNames[speakerId] = newName;
    },

    /** @param {string} speakerId @param {string} color */
    setSpeakerColor(speakerId, color) {
      this.speakerColors[speakerId] = color;
    },

    /**
     * Register a new speaker id. The id is generated by the caller so the
     * segment-assignment dropdown can use a freshly-created speaker
     * immediately. Returns the id.
     * @param {string} [displayName]
     * @returns {string}
     */
    addSpeaker(displayName) {
      const id = nextSpeakerId(this.speakerList);
      if (!this.addedSpeakerIds.includes(id)) {
        this.addedSpeakerIds.push(id);
      }
      if (displayName) this.speakerNames[id] = displayName;
      return id;
    },

    /**
     * Remove a speaker id. Segments that referenced it become unassigned
     * (`null`) so the user can reassign them. The display name mapping is
     * cleared.
     * @param {string} speakerId
     */
    removeSpeaker(speakerId) {
      if (this.speakerList.length <= 1) return;
      this.addedSpeakerIds = this.addedSpeakerIds.filter(
        (id) => id !== speakerId,
      );
      delete this.speakerNames[speakerId];
      delete this.speakerColors[speakerId];
      this.segments = this.segments.map((segment) =>
        segment.speaker === speakerId ? { ...segment, speaker: null } : segment,
      );
    },

    /**
     * @param {string} segmentId
     * @param {string | null} speakerId
     */
    assignSegmentSpeaker(segmentId, speakerId) {
      this.segments = this.segments.map((segment) =>
        segment.id === segmentId ? { ...segment, speaker: speakerId } : segment,
      );
      if (speakerId) {
        this.addedSpeakerIds = this.addedSpeakerIds.filter(
          (id) => id !== speakerId,
        );
      }
    },

    /**
     * Replace a line's text. Its word timings no longer match the new words,
     * so they are dropped and the line shows like a cloud line: highlighted as
     * a whole during playback, with no word-by-word highlight.
     * @param {string} segmentId
     * @param {string} text
     * @returns {boolean} whether the line changed
     */
    updateSegmentText(segmentId, text) {
      const nextText = `${text ?? ""}`.trim();
      if (!nextText) return false;
      const index = this.segments.findIndex(
        (segment) => segment.id === segmentId,
      );
      if (index === -1) return false;
      const segment = this.segments[index];
      if (`${segment.text ?? ""}`.trim() === nextText) return false;
      const { words: _words, ...rest } = segment;
      const segments = [...this.segments];
      segments[index] = { ...rest, text: nextText };
      this.segments = segments;
      this.hasManualEdits = true;
      return true;
    },

    /**
     * Replace matched ranges across lines. Changed lines lose their word
     * timings, like a manual edit. A line the replacement would leave empty
     * is left alone.
     * @param {Array<{ segmentId: string, start: number, end: number }>} matches
     * @param {string} replacement
     * @returns {{
     *   replacedCount: number,
     *   lineCount: number,
     *   undo: Array<{ before: TranscriptSegment, afterText: string }>,
     * }}
     */
    replaceInSegments(matches, replacement) {
      /** @type {Map<string, Array<{ start: number, end: number }>>} */
      const rangesBySegment = new Map();
      for (const { segmentId, start, end } of matches) {
        const ranges = rangesBySegment.get(segmentId) ?? [];
        ranges.push({ start, end });
        rangesBySegment.set(segmentId, ranges);
      }
      let replacedCount = 0;
      /** @type {Array<{ before: TranscriptSegment, afterText: string }>} */
      const undo = [];
      const segments = this.segments.map((segment) => {
        const ranges = rangesBySegment.get(segment.id);
        if (!ranges) return segment;
        const afterText = replaceRanges(
          `${segment.text ?? ""}`,
          ranges,
          replacement,
        ).trim();
        if (!afterText || afterText === `${segment.text ?? ""}`.trim())
          return segment;
        replacedCount += ranges.length;
        undo.push({ before: segment, afterText });
        const { words: _words, ...rest } = segment;
        return { ...rest, text: afterText };
      });
      if (undo.length) {
        this.segments = segments;
        this.hasManualEdits = true;
      }
      return { replacedCount, lineCount: undo.length, undo };
    },

    /**
     * Undo a `replaceInSegments`, restoring each line (with its word
     * timings) unless it has been changed again since.
     * @param {Array<{ before: TranscriptSegment, afterText: string }>} undo
     * @returns {number} lines restored
     */
    restoreReplacedSegments(undo) {
      const byId = new Map(undo.map((entry) => [entry.before.id, entry]));
      let restored = 0;
      const segments = this.segments.map((segment) => {
        const entry = byId.get(segment.id);
        if (!entry || segment.text !== entry.afterText) return segment;
        restored += 1;
        return entry.before;
      });
      if (restored) this.segments = segments;
      return restored;
    },

    /**
     * Remove a line from the transcript (the audio is left as it is). It
     * stays in `deletedSegments` so it can be shown struck through and
     * restored.
     * @param {string} segmentId
     * @returns {boolean} whether a line was deleted
     */
    deleteSegment(segmentId) {
      const segment = this.segments.find(
        (existing) => existing.id === segmentId,
      );
      if (!segment) return false;
      this.segments = this.segments.filter(
        (existing) => existing.id !== segmentId,
      );
      this.deletedSegments = [...this.deletedSegments, segment];
      this.hasManualEdits = true;
      return true;
    },

    /**
     * Put a deleted line back at its place in time.
     * @param {string} segmentId
     * @returns {boolean} whether a line was restored
     */
    restoreSegment(segmentId) {
      const segment = this.deletedSegments.find(
        (existing) => existing.id === segmentId,
      );
      if (!segment) return false;
      this.deletedSegments = this.deletedSegments.filter(
        (existing) => existing.id !== segmentId,
      );
      const at = this.segments.findIndex(
        (existing) => existing.start > segment.start,
      );
      const segments = [...this.segments];
      segments.splice(at === -1 ? segments.length : at, 0, segment);
      this.segments = segments;
      return true;
    },

    /** @param {ExecutionEnv} env */
    setExecutionEnv(env) {
      this.executionEnv = env;
      localStorage.setItem(STORAGE_KEY_ENV, env);
    },

    /** @param {SpeakerScale} scale */
    setSpeakerScale(scale) {
      this.speakerScale = parseSpeakerScale(scale);
    },

    /** @param {string} language */
    setTranscriptionLanguage(language) {
      this.transcriptionLanguage = normalizeTranscriptionLanguage(language);
    },

    /** @param {number} count */
    setSpeakerCount(count) {
      this.speakerCount = clampLargeGroupSpeakers(Number(count));
    },

    /** @param {boolean} enabled */
    setEnableDiarization(enabled) {
      this.enableDiarization = enabled;
    },

    /** @param {boolean} mode */
    setLiveMode(mode) {
      this.liveMode = mode;
    },

    clearLiveState() {
      this.isListening = false;
      this.isPaused = false;
      this.micLevel = 0;
      this.liveElapsed = null;
      this.micInputState = this.selectedMicAvailable ? "ready" : "unavailable";
      this.micInputError = null;
    },

    /**
     * @param {{
     *   availableMics: Array<{ deviceId: string, label: string, available: boolean, isSystemDefault: boolean }>,
     *   selectedMicId: string,
     *   selectedMicLabel: string,
     *   selectedMicAvailable: boolean,
     * }} payload
     */
    setMicrophoneDevices(payload) {
      this.availableMics = payload.availableMics;
      this.selectedMicId = payload.selectedMicId;
      this.selectedMicLabel = payload.selectedMicLabel;
      this.selectedMicAvailable = payload.selectedMicAvailable;
      if (!payload.selectedMicAvailable && this.micInputState === "ready") {
        this.micInputState =
          this.isListening && !this.isPaused ? "interrupted" : "unavailable";
      }
      if (
        payload.selectedMicAvailable &&
        this.micInputState === "unavailable"
      ) {
        this.micInputState = "ready";
      }
    },

    /**
     * @param {string | null} deviceId
     */
    selectMicrophone(deviceId) {
      const nextId = deviceId || SYSTEM_DEFAULT_MIC_ID;
      const mic = this.availableMics.find(
        (candidate) => candidate.deviceId === nextId,
      );
      this.selectedMicId = nextId;
      this.selectedMicLabel =
        mic?.label ||
        (nextId === SYSTEM_DEFAULT_MIC_ID
          ? "System default"
          : "Selected microphone");
      this.selectedMicAvailable = mic?.available !== false;
      this.micInputState = this.selectedMicAvailable ? "ready" : "unavailable";
      this.micInputError = null;
    },

    /**
     * @param {'ready' | 'switching' | 'interrupted' | 'unavailable'} state
     */
    setMicInputState(state) {
      this.micInputState = state;
    },

    /**
     * @param {{ code: string, message: string, recoverable: boolean } | null} error
     */
    setMicInputError(error) {
      this.micInputError = error;
    },
  },
});

/**
 * @typedef {ReturnType<typeof useTranscriptionStore>} TranscriptionStore
 */

/**
 * @param {string | null} value
 * @returns {SpeakerScale}
 */
function parseSpeakerScale(value) {
  return value === "large" ? "large" : "group";
}

/**
 * Language and speaker options are chosen per recording, so every new file
 * and page load starts from English with automatic identification (up to 8).
 */
function defaultRecordingOptions() {
  return {
    enableDiarization: true,
    /** @type {import('@/features/transcription/lib/engineSelection').TranscriptionLanguage} "zh" and "zh-en" use SenseVoice instead of Parakeet */
    transcriptionLanguage: normalizeTranscriptionLanguage(null),
    /** @type {SpeakerScale} "large" uses the clustering diarizer for more than 8 speakers */
    speakerScale: /** @type {SpeakerScale} */ ("group"),
    /** Expected number of speakers for a large group. */
    speakerCount: clampLargeGroupSpeakers(undefined),
  };
}

/**
 * @param {string | null} value
 * @returns {ExecutionEnv}
 */
function parseExecutionEnv(value) {
  return value === "webgpu" || value === "wasm" || value === "auto"
    ? value
    : "auto";
}

/**
 * Generate a fresh "Speaker N" id that doesn't collide with the existing
 * speaker set. Diarization emits ids like "Speaker 1", "Speaker 2" etc., so we
 * keep the same naming.
 * @param {string[]} existing
 * @returns {string}
 */
function nextSpeakerId(existing) {
  const used = new Set(existing);
  for (let i = 1; i <= existing.length + 1; i += 1) {
    const candidate = `Speaker ${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `Speaker ${existing.length + 1}`;
}
