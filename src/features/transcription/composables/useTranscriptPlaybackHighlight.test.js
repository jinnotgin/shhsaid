import { describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import { useTranscriptPlaybackHighlight } from "./useTranscriptPlaybackHighlight.js";

/** A stand-in for a DOM element: just the attribute calls the highlight makes. */
function fakeElement() {
  const attributes = new Map();
  return {
    attributes,
    isConnected: true,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
    /** @type {Record<string, any>} */
    words: {},
    querySelector(selector) {
      const index = /data-word-index="(\d+)"/.exec(selector)?.[1];
      return index === undefined ? null : (this.words[index] ?? null);
    },
  };
}

function setup() {
  const rows = { a: fakeElement(), b: fakeElement() };
  rows.a.words = { 0: fakeElement(), 1: fakeElement() };
  rows.b.words = { 0: fakeElement() };
  const time = ref(0);
  const segments = ref([
    {
      id: "a",
      start: 0,
      end: 2,
      words: [
        { start: 0, end: 1 },
        { start: 1, end: 2 },
      ],
    },
    { id: "b", start: 2, end: 3, words: [{ start: 2, end: 3 }] },
  ]);
  const highlight = useTranscriptPlaybackHighlight({
    time,
    segments,
    getRow: (id) => rows[id] ?? null,
  });
  return { rows, time, segments, highlight };
}

const playing = (element) => element.attributes.has("data-playing");

describe("useTranscriptPlaybackHighlight", () => {
  it("marks the playing line and word, and moves the mark as time passes", async () => {
    const { rows, time, highlight } = setup();
    time.value = 0.5;
    await nextTick();
    expect(playing(rows.a)).toBe(true);
    expect(playing(rows.a.words[0])).toBe(true);
    expect(highlight.activeSegmentId.value).toBe("a");

    time.value = 1.5;
    await nextTick();
    expect(playing(rows.a.words[0])).toBe(false);
    expect(playing(rows.a.words[1])).toBe(true);

    time.value = 2.5;
    await nextTick();
    expect(playing(rows.a)).toBe(false);
    expect(playing(rows.a.words[1])).toBe(false);
    expect(playing(rows.b)).toBe(true);
    expect(playing(rows.b.words[0])).toBe(true);
    expect(highlight.activeSegmentId.value).toBe("b");
  });

  it("clears every mark when nothing is playing", async () => {
    const { rows, time, highlight } = setup();
    time.value = 0.5;
    await nextTick();
    time.value = 10;
    await nextTick();
    expect(playing(rows.a)).toBe(false);
    expect(playing(rows.a.words[0])).toBe(false);
    expect(highlight.activeSegmentId.value).toBe(null);
  });

  it("re-marks a line whose element was replaced by a re-render", async () => {
    const { rows, time, highlight } = setup();
    time.value = 0.5;
    await nextTick();
    const replaced = fakeElement();
    replaced.words = { 0: fakeElement() };
    rows.a.isConnected = false;
    rows.a = replaced;
    highlight.repaint();
    expect(playing(replaced)).toBe(true);
    expect(playing(replaced.words[0])).toBe(true);
  });
});
