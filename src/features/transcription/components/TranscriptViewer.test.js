import { it, expect } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import TranscriptViewer from "./TranscriptViewer.vue";

it("renders matches, deleted lines and real word timings without an engine or store", async () => {
  const transcriptSegments = ["First", "Second", "Deleted", "Edited"].map(
    (text, start) => ({
      id: text,
      text,
      start,
      end: start + 1,
      speaker: null,
      deleted: start === 2,
      words: start === 3 ? [] : [{ text, start, end: start + 1 }],
    }),
  );
  const html = await renderToString(
    h(TooltipProvider, {}, () =>
      h(TranscriptViewer, {
        transcriptSegments,
        query: "Sec",
        matches: [{ segmentId: "Second", start: 0, end: 3 }],
        currentMatchIndex: 0,
        speakerColorMap: new Map(),
        speakerLabel: String,
        playbackTime: () => 0,
        canEditLines: true,
      }),
    ),
  );
  expect(html).toContain("0:00");
  expect(html).toMatch(/<mark[^>]*>Sec<\/mark>/);
  expect(html).toContain("Undo delete");
  expect(html).toContain("Edited");
  expect(html.match(/data-word-index="0"/g)).toHaveLength(1);
});
