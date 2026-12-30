import { describe, expect, it } from "vitest";
import { fitWaveformBarCount, resampleWaveform } from "./waveformLayout.js";

describe("fitWaveformBarCount", () => {
  it("keeps every sample when the width is unknown", () => {
    expect(fitWaveformBarCount(0, 260)).toBe(260);
    expect(fitWaveformBarCount(Number.NaN, 260)).toBe(260);
  });

  it("caps at the sample count on wide tracks", () => {
    expect(fitWaveformBarCount(2000, 260)).toBe(260);
  });

  it("fits 1px bars with 2px gaps on narrow tracks", () => {
    // 228 bars * 1px + 227 gaps * 2px = 682px
    expect(fitWaveformBarCount(682, 260)).toBe(228);
    expect(fitWaveformBarCount(1, 260)).toBe(1);
  });
});

describe("resampleWaveform", () => {
  it("returns the input when no reduction is needed", () => {
    const samples = [0.1, 0.5, 0.2];
    expect(resampleWaveform(samples, 3)).toBe(samples);
    expect(resampleWaveform(samples, 10)).toBe(samples);
  });

  it("keeps the peak of each bucket", () => {
    expect(resampleWaveform([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
  });

  it("covers the whole source, including the end", () => {
    const samples = Array.from({ length: 260 }, (_, index) =>
      index === 259 ? 1 : 0,
    );
    const result = resampleWaveform(samples, 100);
    expect(result).toHaveLength(100);
    expect(result[99]).toBe(1);
  });
});
