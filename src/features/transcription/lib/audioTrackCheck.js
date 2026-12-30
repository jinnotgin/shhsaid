/**
 * Fast audio-track check for a picked file, read from the container header
 * with mediabunny (a few milliseconds, no WASM). Formats mediabunny cannot
 * read, such as AVI, report "unknown" and are left to the FFmpeg probe that
 * runs when transcription starts.
 */

/** @returns {Promise<Pick<typeof import("mediabunny"), "Input" | "BlobSource" | "ALL_FORMATS">>} */
const loadMediabunny = () => import("mediabunny");

/**
 * @param {File} file
 * @param {typeof loadMediabunny} [load]
 * @returns {Promise<"present" | "missing" | "unknown">}
 */
export async function checkAudioTrack(file, load = loadMediabunny) {
  let input;
  try {
    const { Input, BlobSource, ALL_FORMATS } = await load();
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const tracks = await input.getAudioTracks();
    return tracks.length ? "present" : "missing";
  } catch {
    return "unknown";
  } finally {
    input?.dispose();
  }
}
