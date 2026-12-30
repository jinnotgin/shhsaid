/**
 * Which way out a failed transcription should offer. Most failures can
 * succeed on another attempt or processing option; a file with no audio
 * track never will, so only a different file helps.
 * @param {{ code: string } | null | undefined} error
 * @returns {"retry" | "choose-file"}
 */
export function failureRecovery(error) {
  return error?.code === "NO_AUDIO_TRACK" ? "choose-file" : "retry";
}
