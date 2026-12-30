/** Gap between waveform bars, in px. Must match the `gap-[2px]` on the bar rows. */
export const WAVEFORM_BAR_GAP_PX = 2;
/** Narrowest a bar may render, in px. Must match the `min-w-px` on each bar. */
export const WAVEFORM_MIN_BAR_PX = 1;

/**
 * How many bars fit in a track of `width` px without overflowing, capped at
 * `sampleCount`. Returns `sampleCount` when the width is unknown (0 / NaN) so
 * the first render matches the pre-measurement layout.
 *
 * @param {number} width
 * @param {number} sampleCount
 */
export function fitWaveformBarCount(width, sampleCount) {
  if (!Number.isFinite(width) || width <= 0) return sampleCount;
  const fit = Math.floor(
    (width + WAVEFORM_BAR_GAP_PX) / (WAVEFORM_MIN_BAR_PX + WAVEFORM_BAR_GAP_PX),
  );
  return Math.max(1, Math.min(sampleCount, fit));
}

/**
 * Downsample a waveform envelope to `count` bars, keeping each bucket's peak so
 * loud passages stay visible. Each output bar covers an equal slice of the
 * source, so bar positions still map linearly to playback time.
 *
 * @param {number[]} samples
 * @param {number} count
 */
export function resampleWaveform(samples, count) {
  const length = samples.length;
  if (count >= length || length === 0) return samples;
  const result = new Array(count);
  for (let bar = 0; bar < count; bar += 1) {
    const start = Math.floor((bar * length) / count);
    const end = Math.max(start + 1, Math.floor(((bar + 1) * length) / count));
    let peak = 0;
    for (let index = start; index < end; index += 1) {
      if (samples[index] > peak) peak = samples[index];
    }
    result[bar] = peak;
  }
  return result;
}
