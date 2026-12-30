import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useTranscriptionStore } from "./transcriptionStore.js";

describe("speaker identification settings", () => {
  beforeEach(() => {
    const values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
      clear: () => values.clear(),
    });
    setActivePinia(createPinia());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to Nemotron for groups of up to 8 speakers", () => {
    const store = useTranscriptionStore();
    store.setHardwareCapability({
      supported: true,
      backend: "webgpu",
      version: "fp16",
      webgpuAvailable: true,
      reason: "",
      advisory: "none",
    });

    expect(store.enableDiarization).toBe(true);
    expect(store.speakerScale).toBe("group");
    expect(store.engineSelection).toMatchObject({
      asr: { engine: "parakeet", variant: "fp16" },
      diarization: { engine: "nemotron", maxSpeakers: 8 },
    });

    store.setEnableDiarization(false);
    expect(store.engineSelection.diarization).toBeNull();
  });

  it("selects the large-group diarizer for the chosen speaker count", () => {
    const store = useTranscriptionStore();
    expect(store.speakerCount).toBe(10);
    store.setSpeakerScale("large");
    store.setSpeakerCount(14);
    expect(store.engineSelection.diarization).toEqual({
      engine: "sherpa",
      variant: "campplus",
      numSpeakers: 14,
    });
    store.setSpeakerCount(400);
    expect(store.speakerCount).toBe(26);
  });

  it("does not remember speaker settings across reloads", () => {
    localStorage.setItem("transcription-speaker-scale", "large");
    localStorage.setItem("transcription-speaker-count", "14");
    const store = useTranscriptionStore();
    store.setEnableDiarization(false);
    store.setSpeakerScale("large");
    store.setSpeakerCount(20);

    setActivePinia(createPinia());
    const reloaded = useTranscriptionStore();
    expect(reloaded.enableDiarization).toBe(true);
    expect(reloaded.speakerScale).toBe("group");
    expect(reloaded.speakerCount).toBe(10);
  });

  it("picks SenseVoice for Chinese and mixed recordings", () => {
    const store = useTranscriptionStore();
    expect(store.transcriptionLanguage).toBe("en");
    store.setTranscriptionLanguage("zh-en");
    expect(store.engineSelection.asr).toEqual({
      engine: "sensevoice",
      variant: "int8",
      language: "auto",
    });
    store.setTranscriptionLanguage("zh");
    expect(store.engineSelection.asr).toMatchObject({ language: "zh" });
  });

  it("does not remember the transcription language across reloads", () => {
    localStorage.setItem("transcription-language", "zh");
    const store = useTranscriptionStore();
    expect(store.transcriptionLanguage).toBe("en");
    store.setTranscriptionLanguage("zh-en");

    setActivePinia(createPinia());
    expect(useTranscriptionStore().transcriptionLanguage).toBe("en");
  });

  it("resets language and speaker settings when a new file is chosen", () => {
    const store = useTranscriptionStore();
    store.setTranscriptionLanguage("zh");
    store.setEnableDiarization(false);
    store.setSpeakerScale("large");
    store.setSpeakerCount(20);

    store.setFile(new File(["audio"], "next.mp3", { type: "audio/mpeg" }));

    expect(store.transcriptionLanguage).toBe("en");
    expect(store.enableDiarization).toBe(true);
    expect(store.speakerScale).toBe("group");
    expect(store.speakerCount).toBe(10);
  });
});

describe("transcript line editing", () => {
  beforeEach(() => {
    const values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
      clear: () => values.clear(),
    });
    setActivePinia(createPinia());
  });
  afterEach(() => vi.unstubAllGlobals());

  function seed(store) {
    store.segments = [
      {
        id: "a",
        start: 0,
        end: 2,
        text: "helo world",
        speaker: "Speaker 1",
        words: [
          { text: "helo", start: 0, end: 1 },
          { text: "world", start: 1, end: 2 },
        ],
      },
      { id: "b", start: 2, end: 4, text: "second line", speaker: "Speaker 2" },
    ];
  }

  it("starts with no manual edits", () => {
    expect(useTranscriptionStore().hasManualEdits).toBe(false);
  });

  it("replaces a line's text and drops its word timings", () => {
    const store = useTranscriptionStore();
    seed(store);

    expect(store.updateSegmentText("a", "  hello world ")).toBe(true);

    expect(store.segments[0]).toEqual({
      id: "a",
      start: 0,
      end: 2,
      text: "hello world",
      speaker: "Speaker 1",
    });
    expect(store.segments[1].text).toBe("second line");
    expect(store.hasManualEdits).toBe(true);
  });

  it("leaves the line and its word timings alone when the text is unchanged", () => {
    const store = useTranscriptionStore();
    seed(store);

    expect(store.updateSegmentText("a", " helo world")).toBe(false);

    expect(store.segments[0].words).toHaveLength(2);
    expect(store.hasManualEdits).toBe(false);
  });

  it("does not save empty text or unknown lines", () => {
    const store = useTranscriptionStore();
    seed(store);

    expect(store.updateSegmentText("a", "   ")).toBe(false);
    expect(store.updateSegmentText("missing", "text")).toBe(false);

    expect(store.segments[0].text).toBe("helo world");
    expect(store.hasManualEdits).toBe(false);
  });

  it("deletes a line but keeps it on screen, struck through, until the page is left", () => {
    const store = useTranscriptionStore();
    seed(store);
    const original = store.segments[0];

    expect(store.deleteSegment("a")).toBe(true);

    expect(store.segments.map((segment) => segment.id)).toEqual(["b"]);
    expect(store.hasManualEdits).toBe(true);
    expect(store.segmentsWithDeleted).toEqual([
      { ...original, deleted: true },
      { ...store.segments[0], deleted: false },
    ]);
    expect(store.deleteSegment("a")).toBe(false);
    expect(store.deleteSegment("missing")).toBe(false);
  });

  it("restores deleted lines in time order, whatever order they are undone in", () => {
    const store = useTranscriptionStore();
    seed(store);
    store.segments = [
      ...store.segments,
      { id: "c", start: 4, end: 6, text: "third line", speaker: null },
    ];

    store.deleteSegment("a");
    store.deleteSegment("b");
    expect(store.segmentsWithDeleted.map((segment) => segment.id)).toEqual([
      "a",
      "b",
      "c",
    ]);

    expect(store.restoreSegment("b")).toBe(true);
    expect(store.segments.map((segment) => segment.id)).toEqual(["b", "c"]);
    expect(store.restoreSegment("a")).toBe(true);
    expect(store.segments.map((segment) => segment.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(store.deletedSegments).toEqual([]);
    expect(store.restoreSegment("a")).toBe(false);
  });

  it("drops struck-through lines when the transcript is cleared", () => {
    const store = useTranscriptionStore();
    seed(store);
    store.deleteSegment("a");

    store.clearFile();

    expect(store.deletedSegments).toEqual([]);
  });

  it("forgets manual edits when a new file is picked or cleared", () => {
    const store = useTranscriptionStore();
    seed(store);
    store.deleteSegment("a");

    store.clearFile();
    expect(store.hasManualEdits).toBe(false);

    seed(store);
    store.deleteSegment("a");
    store.setFile(new File(["x"], "memo.mp3"));
    expect(store.hasManualEdits).toBe(false);
  });

  it("replaces matches across lines and can undo exactly that", () => {
    const store = useTranscriptionStore();
    seed(store);

    const result = store.replaceInSegments(
      [
        { segmentId: "a", start: 0, end: 4 },
        { segmentId: "b", start: 0, end: 6 },
      ],
      "Hello",
    );

    expect(result.replacedCount).toBe(2);
    expect(result.lineCount).toBe(2);
    expect(store.segments.map((segment) => segment.text)).toEqual([
      "Hello world",
      "Hello line",
    ]);
    expect("words" in store.segments[0]).toBe(false);
    expect(store.hasManualEdits).toBe(true);

    // A later edit to one line is kept; only the untouched line is undone.
    store.updateSegmentText("b", "edited after");
    expect(store.restoreReplacedSegments(result.undo)).toBe(1);
    expect(store.segments[0].text).toBe("helo world");
    expect(store.segments[0].words).toHaveLength(2);
    expect(store.segments[1].text).toBe("edited after");
  });

  it("skips a line a replacement would leave empty", () => {
    const store = useTranscriptionStore();
    seed(store);

    const result = store.replaceInSegments(
      [{ segmentId: "b", start: 0, end: 11 }],
      "  ",
    );

    expect(result.replacedCount).toBe(0);
    expect(store.segments[1].text).toBe("second line");
    expect(store.hasManualEdits).toBe(false);
  });
});
