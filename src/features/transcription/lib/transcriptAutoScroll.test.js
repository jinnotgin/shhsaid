import { describe, expect, it } from "vitest";
import {
  isRectInView,
  needsCentring,
  shouldFollowPlayback,
} from "./transcriptAutoScroll.js";

describe("shouldFollowPlayback", () => {
  const inView = (ids) => (id) => ids.includes(id);
  const below = (ids) => (id) => ids.includes(id);

  it("follows to the next line while the line that was playing is on screen", () => {
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: "b",
        isInView: inView(["a"]),
        needsCentring: () => true,
      }),
    ).toBe(true);
  });

  it("stays put once the reader has scrolled away from the playing line", () => {
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: "b",
        isInView: inView([]),
        needsCentring: () => true,
      }),
    ).toBe(false);
  });

  it("does not move for the line the reader just clicked", () => {
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: "b",
        skipId: "b",
        isInView: inView(["a", "b"]),
        needsCentring: () => true,
      }),
    ).toBe(false);
  });

  it("after a gap with no line playing, follows only if the new line is on screen", () => {
    expect(
      shouldFollowPlayback({
        previousId: null,
        nextId: "b",
        isInView: inView(["b"]),
        needsCentring: () => true,
      }),
    ).toBe(true);
    expect(
      shouldFollowPlayback({
        previousId: null,
        nextId: "b",
        isInView: inView([]),
        needsCentring: () => true,
      }),
    ).toBe(false);
  });

  it("leaves a next line that is still above the middle where it is", () => {
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: "b",
        isInView: inView(["a", "b"]),
        needsCentring: below([]),
      }),
    ).toBe(false);
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: "b",
        isInView: inView(["a", "b"]),
        needsCentring: below(["b"]),
      }),
    ).toBe(true);
  });

  it("does nothing when no line is playing", () => {
    expect(
      shouldFollowPlayback({
        previousId: "a",
        nextId: null,
        isInView: inView(["a"]),
        needsCentring: () => true,
      }),
    ).toBe(false);
  });
});

describe("needsCentring", () => {
  const viewport = { top: 100, bottom: 500 };

  it("is false for a row that starts in the top half", () => {
    expect(needsCentring({ top: 120, bottom: 200 }, viewport)).toBe(false);
    // Straddling the middle still starts above it.
    expect(needsCentring({ top: 250, bottom: 400 }, viewport)).toBe(false);
  });

  it("is true for a row that starts below the middle or off screen", () => {
    expect(needsCentring({ top: 320, bottom: 400 }, viewport)).toBe(true);
    expect(needsCentring({ top: 600, bottom: 700 }, viewport)).toBe(true);
    expect(needsCentring({ top: 0, bottom: 80 }, viewport)).toBe(true);
  });
});

describe("isRectInView", () => {
  const viewport = { top: 100, bottom: 500 };

  it("counts a row that is partly visible", () => {
    expect(isRectInView({ top: 450, bottom: 600 }, viewport)).toBe(true);
    expect(isRectInView({ top: 50, bottom: 120 }, viewport)).toBe(true);
  });

  it("does not count a row fully above or below", () => {
    expect(isRectInView({ top: 0, bottom: 100 }, viewport)).toBe(false);
    expect(isRectInView({ top: 500, bottom: 600 }, viewport)).toBe(false);
  });
});
