import { describe, expect, it, vi } from "vitest";
import { checkAudioTrack } from "./audioTrackCheck.js";

/**
 * Stand-in for the mediabunny module: an Input that reports a fixed number
 * of audio tracks, or fails the way an unrecognised container does.
 * @param {{ audioTracks?: number, error?: Error }} behaviour
 */
function fakeMediabunny({ audioTracks = 0, error } = {}) {
  const dispose = vi.fn();
  class Input {
    async getAudioTracks() {
      if (error) throw error;
      return Array.from({ length: audioTracks }, () => ({}));
    }
    dispose() {
      dispose();
    }
  }
  return {
    dispose,
    load: /** @type {any} */ (
      async () => ({ Input, BlobSource: class {}, ALL_FORMATS: [] })
    ),
  };
}

const file = new File([new Uint8Array([1])], "clip.mp4", { type: "video/mp4" });

describe("checkAudioTrack", () => {
  it("reports a missing track for a readable file with no audio", async () => {
    const media = fakeMediabunny({ audioTracks: 0 });
    await expect(checkAudioTrack(file, media.load)).resolves.toBe("missing");
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("reports a present track for a file with audio", async () => {
    const media = fakeMediabunny({ audioTracks: 2 });
    await expect(checkAudioTrack(file, media.load)).resolves.toBe("present");
  });

  it("leaves a container it cannot read to the decoder", async () => {
    const media = fakeMediabunny({
      error: new Error("Input has an unsupported or unrecognizable format."),
    });
    await expect(checkAudioTrack(file, media.load)).resolves.toBe("unknown");
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("leaves the decision to the decoder when the reader fails to load", async () => {
    await expect(
      checkAudioTrack(file, async () => {
        throw new Error("chunk load failed");
      }),
    ).resolves.toBe("unknown");
  });
});
