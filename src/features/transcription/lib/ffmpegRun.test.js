import { describe, expect, it } from "vitest";
import {
  createFfmpegLogTail,
  parseInputProbeLog,
  runFfmpegStep,
} from "./ffmpegRun.js";

describe("createFfmpegLogTail", () => {
  it("keeps only the most recent non-empty lines", () => {
    const tail = createFfmpegLogTail(2);
    tail.push("first");
    tail.push("   ");
    tail.push("second");
    tail.push("third");
    expect(tail.lines()).toEqual(["second", "third"]);
  });

  it("clears collected lines", () => {
    const tail = createFfmpegLogTail();
    tail.push("noise");
    tail.clear();
    expect(tail.lines()).toEqual([]);
  });
});

describe("runFfmpegStep", () => {
  it("returns normally when FFmpeg exits with code 0", async () => {
    const tail = createFfmpegLogTail();
    await expect(
      runFfmpegStep("Audio decode", tail, async () => 0),
    ).resolves.toBeUndefined();
  });

  it("throws the stage, exit code, and last log lines on failure", async () => {
    const tail = createFfmpegLogTail();
    tail.push("stale line from an earlier run");
    await expect(
      runFfmpegStep("Review proxy encode", tail, async () => {
        tail.push("Stream #0:0: Audio: aac");
        tail.push("Unknown encoder 'libopus'");
        return 1;
      }),
    ).rejects.toThrow(
      "Review proxy encode failed (FFmpeg exit 1): Stream #0:0: Audio: aac | Unknown encoder 'libopus'",
    );
  });

  it("reports the exit code alone when FFmpeg logged nothing", async () => {
    const tail = createFfmpegLogTail();
    await expect(
      runFfmpegStep("Duration probe", tail, async () => -1),
    ).rejects.toThrow("Duration probe failed (FFmpeg exit -1)");
  });
});

const VIDEO_WITH_AUDIO = [
  "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/mounted-input/clip.mp4':",
  "Metadata:",
  "major_brand     : isom",
  "Duration: 00:01:02.50, start: 0.000000, bitrate: 412 kb/s",
  "Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p, 1280x720",
  "Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s",
  "At least one output file must be specified",
];

describe("parseInputProbeLog", () => {
  it("finds the audio track and duration of a video with sound", () => {
    expect(parseInputProbeLog(VIDEO_WITH_AUDIO)).toEqual({
      readable: true,
      hasAudio: true,
      duration: 62.5,
    });
  });

  it("finds the single stream of an audio file", () => {
    expect(
      parseInputProbeLog([
        "Input #0, mp3, from '/mounted-input/talk.mp3':",
        "Duration: 01:00:00.00, start: 0.025057, bitrate: 128 kb/s",
        "Stream #0:0: Audio: mp3, 44100 Hz, stereo, fltp, 128 kb/s",
      ]),
    ).toEqual({ readable: true, hasAudio: true, duration: 3600 });
  });

  it("reports no audio track for a readable video without sound", () => {
    expect(
      parseInputProbeLog(
        VIDEO_WITH_AUDIO.filter((line) => !line.includes(": Audio:")),
      ),
    ).toMatchObject({ readable: true, hasAudio: false });
  });

  it("leaves the duration unknown when the container does not report one", () => {
    expect(
      parseInputProbeLog([
        "Input #0, matroska,webm, from '/mounted-input/live.webm':",
        "Duration: N/A, start: 0.000000, bitrate: N/A",
        "Stream #0:0: Audio: opus, 48000 Hz, mono, fltp",
      ]).duration,
    ).toBeNull();
  });

  it("marks a file FFmpeg could not open as unreadable", () => {
    expect(
      parseInputProbeLog([
        "/mounted-input/notes.txt: Invalid data found when processing input",
      ]),
    ).toEqual({ readable: false, hasAudio: false, duration: null });
  });
});
