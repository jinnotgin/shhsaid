import { describe, expect, it } from "vitest";
import { failureRecovery } from "./failureRecovery.js";

/** @param {string} code */
const failure = (code) => ({ code, message: "", recoverable: true });

describe("failureRecovery", () => {
  it("sends a file without an audio track back to file choice", () => {
    expect(failureRecovery(failure("NO_AUDIO_TRACK"))).toBe("choose-file");
  });

  it("offers a retry when another attempt or processing option can help", () => {
    for (const code of [
      "TRANSCODE_FAILED",
      "ASR_FAILED",
      "ASR_EMPTY_RESULT",
      "OUT_OF_MEMORY",
      "UNKNOWN",
    ]) {
      expect(failureRecovery(failure(code))).toBe("retry");
    }
  });

  it("offers a retry when the failure is unclassified", () => {
    expect(failureRecovery(null)).toBe("retry");
  });
});
