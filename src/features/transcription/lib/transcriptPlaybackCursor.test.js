import { describe, expect, it } from "vitest";
import { findPlaybackCursor } from "./transcriptPlaybackCursor.js";

const segments = [
  {
    id: "a",
    start: 0,
    end: 2,
    words: [
      { start: 0, end: 0.5 },
      { start: 0.6, end: 1.2 },
      { start: 1.3, end: 2 },
    ],
  },
  { id: "gone", start: 2, end: 3, deleted: true, words: [] },
  {
    id: "b",
    start: 3,
    end: 5,
    words: [
      { start: 3, end: 4, estimated: true },
      { start: 4, end: 5, estimated: true },
    ],
  },
];

describe("findPlaybackCursor", () => {
  it("finds the line and word playing at a time", () => {
    expect(findPlaybackCursor(segments, 0.8)).toEqual({
      segmentId: "a",
      wordIndex: 1,
    });
  });

  it("keeps the line but no word in a gap between words", () => {
    expect(findPlaybackCursor(segments, 0.55)).toEqual({
      segmentId: "a",
      wordIndex: -1,
    });
  });

  it("never lands on a deleted line", () => {
    expect(findPlaybackCursor(segments, 2.5)).toEqual({
      segmentId: null,
      wordIndex: -1,
    });
  });

  it("does not highlight estimated word timings", () => {
    expect(findPlaybackCursor(segments, 3.5)).toEqual({
      segmentId: "b",
      wordIndex: -1,
    });
  });

  it("returns nothing outside every line", () => {
    expect(findPlaybackCursor(segments, 9)).toEqual({
      segmentId: null,
      wordIndex: -1,
    });
    expect(findPlaybackCursor([], 1)).toEqual({
      segmentId: null,
      wordIndex: -1,
    });
  });

  it("at a shared boundary, the line that is starting wins", () => {
    const adjacent = [
      { id: "x", start: 0, end: 2, words: [{ start: 1, end: 2 }] },
      {
        id: "y",
        start: 2,
        end: 4,
        words: [
          { start: 2, end: 3 },
          { start: 3, end: 4 },
        ],
      },
    ];
    expect(findPlaybackCursor(adjacent, 2)).toEqual({
      segmentId: "y",
      wordIndex: 0,
    });
    expect(findPlaybackCursor(adjacent, 3)).toEqual({
      segmentId: "y",
      wordIndex: 1,
    });
    // The very end of the last line still counts.
    expect(findPlaybackCursor(adjacent, 4)).toEqual({
      segmentId: "y",
      wordIndex: 1,
    });
  });

  it("picks the earlier line where two lines overlap", () => {
    const overlapping = [
      { id: "x", start: 0, end: 2, words: [] },
      { id: "y", start: 1.5, end: 3, words: [] },
    ];
    expect(findPlaybackCursor(overlapping, 1.8).segmentId).toBe("x");
  });
});
