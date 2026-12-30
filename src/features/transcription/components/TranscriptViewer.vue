<script setup>
import { computed, ref, nextTick, watch, onMounted, onUpdated } from "vue";
import { ChevronDown, Plus, RotateCcw, Pencil, Trash2 } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranscriptPlaybackHighlight } from "../composables/useTranscriptPlaybackHighlight.js";
import {
  isRectInView,
  needsCentring,
  shouldFollowPlayback,
} from "../lib/transcriptAutoScroll.js";
import { splitByRanges } from "../lib/transcriptFind.js";
import { segmentWords, formatDuration } from "../lib/transcriptDisplay.js";

/** @typedef {import("../lib/transcriptionDb.js").TranscriptSegment & {deleted?:boolean,speakerLabel?:string|null}} ViewerSegment */
const props = defineProps({
  transcriptId: String,
  transcriptSegments: {
    type: /** @type {import("vue").PropType<ViewerSegment[]>} */ (Array),
    required: true,
  },
  matches: {
    type: /** @type {import("vue").PropType<import("../lib/transcriptFind.js").TranscriptMatch[]>} */ (
      Array
    ),
    required: true,
  },
  query: { type: String, default: "" },
  currentMatchIndex: Number,
  canEditLines: Boolean,
  hasAudio: Boolean,
  playing: Boolean,
  playbackTime: {
    type: /** @type {import("vue").PropType<()=>number>} */ (Function),
    required: true,
  },
  enableDiarization: Boolean,
  speakerIds: /** @type {import("vue").PropType<string[]>} */ (Array),
  speakerColorMap: {
    type: /** @type {import("vue").PropType<Map<string,string>>} */ (Map),
    required: true,
  },
  defaultColor: String,
  speakerLabel: {
    type: /** @type {import("vue").PropType<(id:string)=>string>} */ (Function),
    required: true,
  },
});
const emit = defineEmits([
  "play",
  "edit",
  "delete",
  "restore",
  "assign",
  "addSpeaker",
]);
const canDeleteLines = computed(
  () =>
    props.canEditLines &&
    props.transcriptSegments.filter((line) => !line.deleted).length > 1,
);
const segmentRowRefs = new Map();
/** The transcript line open for editing, and its unsaved text. */
const editingSegmentId = ref(/** @type {string | null} */ (null));
const editingSegmentDraft = ref("");
/** @type {HTMLTextAreaElement | null} */
let segmentEditorElement = null;
/** segment id → its matches, each tagged with its global match index. */
const matchesBySegment = computed(() => {
  /** @type {Map<string, Array<{ start: number, end: number, index: number }>>} */
  const bySegment = new Map();
  props.matches.forEach((match, index) => {
    const ranges = bySegment.get(match.segmentId) ?? [];
    ranges.push({ start: match.start, end: match.end, index });
    bySegment.set(match.segmentId, ranges);
  });
  return bySegment;
});
const isFindActive = computed(() => props.query.trim().length > 0);
const segmentWordsById = computed(
  () =>
    new Map(
      props.transcriptSegments.map((segment) => [
        segment.id,
        segmentWords(segment),
      ]),
    ),
);
// Keep the clock out of the template so ticks only repaint the active line and word.
const playbackHighlight = useTranscriptPlaybackHighlight({
  time: computed(props.playbackTime),
  segments: computed(() =>
    props.transcriptSegments.map((segment) => ({
      id: segment.id,
      start: segment.start,
      end: segment.end,
      deleted: segment.deleted,
      words: segmentWordsById.value.get(segment.id),
    })),
  ),
  getRow: (segmentId) => segmentRowRefs.get(segmentId),
});
const activeSegmentId = playbackHighlight.activeSegmentId;
onUpdated(playbackHighlight.repaint);
onMounted(playbackHighlight.repaint);
function playSegment(segment) {
  if (!props.hasAudio) return;
  clickedSegmentId = segment.id === activeSegmentId.value ? null : segment.id;
  emit("play", segment);
}
/** A line the reader clicked to play: it stays where it is on screen. */
let clickedSegmentId = /** @type {string | null} */ (null);

/**
 * Tests a line's on-screen position against the transcript's scroll view.
 *
 * @param {string} segmentId
 * @param {(rect: DOMRect, viewport: { top: number, bottom: number }) => boolean} test
 */
function testSegmentRow(segmentId, test) {
  const row = segmentRowRefs.get(segmentId);
  if (!row?.isConnected) return false;
  const viewport = row.closest("[data-reka-scroll-area-viewport]");
  const bounds = viewport
    ? viewport.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight };
  return test(row.getBoundingClientRect(), bounds);
}

// Playback follows line to line only while the playing line is on screen, and
// only once the next line starts below the middle of the view. Seeking on the
// waveform centres its line separately (scrollToPlaybackTime).
watch(activeSegmentId, async (segmentId, previousId) => {
  const skipId = clickedSegmentId;
  clickedSegmentId = null;
  if (!props.playing) return;
  // Don't scroll the line being edited out from under the cursor.
  if (editingSegmentId.value) return;
  const follow = shouldFollowPlayback({
    previousId,
    nextId: segmentId,
    skipId,
    isInView: (id) => testSegmentRow(id, isRectInView),
    needsCentring: (id) => testSegmentRow(id, needsCentring),
  });
  if (!follow) return;
  await scrollSegmentIntoView(segmentId);
});

function setSegmentRowRef(segmentId, element) {
  if (element) {
    segmentRowRefs.set(segmentId, element);
  } else {
    segmentRowRefs.delete(segmentId);
  }
}

async function scrollSegmentIntoView(segmentId) {
  await nextTick();
  segmentRowRefs.get(segmentId)?.scrollIntoView({
    block: "center",
    behavior: "auto",
  });
}

// Drop an open edit when the user moves to another recording or a re-run starts.
watch(
  [() => props.transcriptId, () => props.canEditLines],
  ([, canEdit], [previousId]) => {
    if (!editingSegmentId.value) return;
    if (!canEdit || props.transcriptId !== previousId) cancelSegmentEdit();
  },
);

function startSegmentEdit(segment) {
  if (!props.canEditLines) return;
  editingSegmentDraft.value = segment.text ?? "";
  editingSegmentId.value = segment.id;
}

function cancelSegmentEdit() {
  editingSegmentId.value = null;
  editingSegmentDraft.value = "";
}

function commitSegmentEdit() {
  const segmentId = editingSegmentId.value;
  if (!segmentId) return;
  const draft = editingSegmentDraft.value;
  cancelSegmentEdit();
  // Clearing a line keeps the old text; deleting is a separate action.
  emit("edit", segmentId, draft);
}

function handleSegmentEditKeydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    cancelSegmentEdit();
    return;
  }
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    commitSegmentEdit();
  }
}

function setSegmentEditorRef(element) {
  segmentEditorElement = /** @type {HTMLTextAreaElement | null} */ (element);
}

// Size and focus the editor once it is in the page with its text: a ref
// callback runs before v-model writes the value, so it would measure an
// empty box and clip the text.
watch(editingSegmentId, async (segmentId) => {
  if (!segmentId) return;
  await nextTick();
  const textarea = segmentEditorElement;
  if (!textarea || editingSegmentId.value !== segmentId) return;
  fitSegmentEditor(textarea);
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
});

/** Grow the editor with its text so it reads like the line it replaces. */
function fitSegmentEditor(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function handleDeleteSegment(segment) {
  if (!canDeleteLines.value) return;
  if (editingSegmentId.value === segment.id) cancelSegmentEdit();
  emit("delete", segment.id);
}

function handleRestoreSegment(segment) {
  if (!props.canEditLines) return;
  emit("restore", segment.id);
}

function speakerStyle(speakerId) {
  const color = props.speakerColorMap.get(speakerId) || props.defaultColor;
  return {
    color,
    borderColor: `${color}4d`,
    backgroundColor: `${color}14`,
  };
}

defineExpose({ scrollSegmentIntoView });
</script>
<template>
  <ScrollArea class="min-h-0 min-w-0 flex-1">
    <div class="mx-auto w-full max-w-full px-4 pb-10 pt-8 sm:px-6 lg:max-w-5xl">
      <div
        v-for="seg in transcriptSegments"
        :key="seg.id"
        :ref="(element) => setSegmentRowRef(seg.id, element)"
        class="group -mx-3 min-w-0 border-b border-border/70 px-3 py-5 last:border-b-0"
        :class="
          seg.deleted
            ? 'opacity-60'
            : [
                'hover:rounded-md hover:bg-foreground/[0.04]',
                hasAudio ? 'cursor-pointer' : '',
                // data-playing is set by the playback highlight.
                'data-[playing]:rounded-md data-[playing]:bg-primary/10 data-[playing]:opacity-100',
                isFindActive &&
                transcriptSegments.length &&
                !matchesBySegment.has(seg.id)
                  ? 'opacity-40 hover:opacity-100'
                  : 'opacity-80 hover:opacity-100',
              ]
        "
        @click="!seg.deleted && editingSegmentId !== seg.id && playSegment(seg)"
      >
        <div
          class="mb-2 flex items-center gap-3 font-mono text-[11px] font-semibold uppercase tracking-[0.1em]"
        >
          <span class="text-muted-foreground">{{
            formatDuration(seg.start) || "0:00"
          }}</span>
          <span
            v-if="enableDiarization && seg.deleted"
            class="inline-flex items-center rounded-full border px-2 py-0.5 normal-case"
            :style="speakerStyle(seg.speaker || 'Speaker 1')"
          >
            {{ seg.speakerLabel || "Unassigned" }}
          </span>
          <DropdownMenu v-else-if="enableDiarization">
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                class="group/speaker-pill inline-flex items-center gap-2 rounded-full border px-2 py-0.5"
                :style="speakerStyle(seg.speaker || 'Speaker 1')"
                @click.stop
              >
                {{ seg.speakerLabel || "Unassigned" }}
                <ChevronDown
                  class="hidden h-3 w-3 group-hover/speaker-pill:block"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" class="w-44">
              <DropdownMenuItem
                v-for="speakerId in speakerIds"
                :key="speakerId"
                @click.stop="emit('assign', seg.id, speakerId)"
              >
                {{ speakerLabel(speakerId) }}
              </DropdownMenuItem>
              <DropdownMenuItem @click.stop="emit('addSpeaker', seg.id)">
                <Plus class="mr-2 h-3.5 w-3.5" />
                Add new speaker
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            v-if="seg.deleted && canEditLines"
            variant="outline"
            size="sm"
            class="ml-auto h-7 gap-1.5 px-2.5 font-sans text-xs font-medium normal-case tracking-normal"
            @click.stop="handleRestoreSegment(seg)"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            Undo delete
          </Button>
          <div
            v-else-if="
              !seg.deleted && canEditLines && editingSegmentId !== seg.id
            "
            class="ml-auto flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-foreground"
                  @click.stop="startSegmentEdit(seg)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                  <span class="sr-only">Edit line</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Edit line</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-destructive"
                  :disabled="!canDeleteLines"
                  @click.stop="handleDeleteSegment(seg)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  <span class="sr-only">Delete line</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{{
                canDeleteLines
                  ? "Delete line"
                  : "A transcript needs at least one line"
              }}</TooltipContent>
            </Tooltip>
          </div>
        </div>
        <div v-if="editingSegmentId === seg.id" class="space-y-2" @click.stop>
          <textarea
            :ref="setSegmentEditorRef"
            v-model="editingSegmentDraft"
            rows="1"
            aria-label="Edit transcript line"
            class="block w-full resize-none overflow-hidden rounded-md border border-input bg-background px-3 py-2 text-lg font-medium leading-8 text-foreground focus:outline-none focus:ring-2 focus:ring-ring md:text-xl md:leading-9"
            @input="fitSegmentEditor($event.target)"
            @keydown="handleSegmentEditKeydown"
            @blur="commitSegmentEdit"
          />
          <p class="text-xs text-muted-foreground">
            Enter to save · Shift+Enter for a new line · Esc to cancel.
            Word-by-word highlighting is turned off for edited lines.
          </p>
        </div>
        <p
          v-else-if="seg.deleted"
          class="max-w-full whitespace-normal break-words text-lg font-medium leading-8 text-muted-foreground line-through decoration-1 [overflow-wrap:anywhere] md:text-xl md:leading-9"
        >
          <span class="sr-only">Deleted line: </span>{{ seg.text }}
        </p>
        <p
          v-else-if="matchesBySegment.has(seg.id)"
          class="max-w-full whitespace-pre-wrap break-words text-lg font-medium leading-8 text-foreground [overflow-wrap:anywhere] md:text-xl md:leading-9"
        >
          <template
            v-for="(part, partIndex) in splitByRanges(
              seg.text,
              matchesBySegment.get(seg.id),
            )"
            :key="`${seg.id}-find-${partIndex}`"
          >
            <mark
              v-if="part.matchIndex !== null"
              class="rounded-sm px-px text-inherit"
              :class="
                part.matchIndex === currentMatchIndex
                  ? 'bg-amber-400 text-amber-950 ring-2 ring-amber-400'
                  : 'bg-amber-200/70 dark:bg-amber-500/30'
              "
              >{{ part.text }}</mark
            ><template v-else>{{ part.text }}</template>
          </template>
        </p>
        <p
          v-else
          class="max-w-full whitespace-normal break-words text-lg font-medium leading-8 text-foreground [overflow-wrap:anywhere] md:text-xl md:leading-9"
        >
          <template
            v-for="(word, wordIndex) in segmentWordsById.get(seg.id)"
            :key="`${seg.id}-${wordIndex}`"
          >
            <!-- Estimated timings are guesses, so those words never highlight. -->
            <span
              class="mr-[0.08em] inline-block rounded px-0.5 text-foreground/80 group-data-[playing]:text-foreground data-[playing]:bg-primary data-[playing]:text-primary-foreground!"
              :data-word-index="word.estimated ? undefined : wordIndex"
            >
              {{ word.text }} </span
            ><wbr />
          </template>
        </p>
      </div>
    </div>
  </ScrollArea>
</template>
