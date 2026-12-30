import { describe, it, expect } from "vitest";
import { reprocessCapabilities } from "./transcriptionCapabilities.js";
const firstPass = {
  result: true,
  hasAudio: true,
  live: true,
  reprocessed: false,
};
describe("reprocess capabilities", () => {
  it("requires a result with audio", () => {
    for (const missing of [{ result: false }, { hasAudio: false }]) {
      expect(
        reprocessCapabilities({ ...firstPass, ...missing }).canReprocess,
      ).toBe(false);
    }
  });
  it("offers local users only the first live pass", () => {
    expect(reprocessCapabilities(firstPass)).toEqual({
      canReprocess: true,
      firstLivePass: true,
    });
    for (const change of [{ live: false }, { reprocessed: true }])
      expect(reprocessCapabilities({ ...firstPass, ...change })).toEqual({
        canReprocess: false,
        firstLivePass: false,
      });
  });
});
