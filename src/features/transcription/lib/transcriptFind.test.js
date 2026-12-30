import { describe, expect, it } from "vitest";
import { findMatches, replaceRanges, splitByRanges } from "./transcriptFind.js";

const segments = [
  { id: "a", text: "HQ said hq is the HQ." },
  { id: "b", text: "Headquarters, not HQs." },
  { id: "c", text: "HQ was deleted", deleted: true },
  { id: "d", text: "nothing here" },
];

describe("findMatches", () => {
  it("finds every match in line order, ignoring case by default", () => {
    expect(findMatches(segments, "hq")).toEqual([
      { segmentId: "a", start: 0, end: 2 },
      { segmentId: "a", start: 8, end: 10 },
      { segmentId: "a", start: 18, end: 20 },
      { segmentId: "b", start: 18, end: 20 },
    ]);
  });

  it("matches case exactly when asked", () => {
    expect(findMatches(segments, "hq", { matchCase: true })).toEqual([
      { segmentId: "a", start: 8, end: 10 },
    ]);
  });

  it("matches whole words only when asked", () => {
    expect(
      findMatches(segments, "HQ", { wholeWord: true }).map((m) => m.segmentId),
    ).toEqual(["a", "a", "a"]);
  });

  it("treats the query as plain text, not a pattern", () => {
    expect(
      findMatches([{ id: "x", text: "cost (SGD) is $5.00" }], "(SGD)"),
    ).toEqual([{ segmentId: "x", start: 5, end: 10 }]);
    expect(findMatches([{ id: "x", text: "a.b" }], ".")).toEqual([
      { segmentId: "x", start: 1, end: 2 },
    ]);
  });

  it("matches across word boundaries and non-Latin text", () => {
    expect(
      findMatches([{ id: "x", text: "schools like Blue House" }], "blue house"),
    ).toEqual([{ segmentId: "x", start: 13, end: 23 }]);
    expect(
      findMatches([{ id: "x", text: "我们 知道 我们" }], "我们"),
    ).toHaveLength(2);
  });

  it("finds nothing for an empty or blank query", () => {
    expect(findMatches(segments, "")).toEqual([]);
    expect(findMatches(segments, "   ")).toEqual([]);
  });
});

describe("replaceRanges", () => {
  it("replaces each range, keeping the rest of the text", () => {
    expect(
      replaceRanges(
        "HQ said hq is the HQ.",
        [
          { start: 0, end: 2 },
          { start: 18, end: 20 },
        ],
        "headquarters",
      ),
    ).toBe("headquarters said hq is the headquarters.");
  });
});

describe("splitByRanges", () => {
  it("splits text into plain and matched parts", () => {
    expect(splitByRanges("a HQ b", [{ start: 2, end: 4, index: 7 }])).toEqual([
      { text: "a ", matchIndex: null },
      { text: "HQ", matchIndex: 7 },
      { text: " b", matchIndex: null },
    ]);
  });
});
