<script setup>
import { computed, nextTick, ref } from "vue";
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  Replace as ReplaceIcon,
  Search,
  WholeWord,
  X,
} from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Find (and optionally replace) over the open transcript. The parent owns
 * the matching; this bar only collects input and reports intents.
 */
const props = defineProps({
  query: { type: String, default: "" },
  replacement: { type: String, default: "" },
  matchCase: { type: Boolean, default: false },
  wholeWord: { type: Boolean, default: false },
  replaceOpen: { type: Boolean, default: false },
  matchCount: { type: Number, default: 0 },
  /** Zero-based index of the current match, or -1 when there is none. */
  currentIndex: { type: Number, default: -1 },
  /** Replace is offered only on a finished transcript that can be edited. */
  canReplace: { type: Boolean, default: false },
  /** Phones: the bar takes over the toolbar and carries its own close button. */
  compact: { type: Boolean, default: false },
});

const emit = defineEmits([
  "update:query",
  "update:replacement",
  "update:matchCase",
  "update:wholeWord",
  "update:replaceOpen",
  "next",
  "previous",
  "replace",
  "replaceAll",
  "close",
]);

const findInputRef = ref(/** @type {HTMLInputElement | null} */ (null));
const replaceInputRef = ref(/** @type {HTMLInputElement | null} */ (null));

const hasQuery = computed(() => props.query.trim().length > 0);
const showReplace = computed(() => props.canReplace && props.replaceOpen);
const countLabel = computed(() => {
  if (!hasQuery.value) return "";
  if (!props.matchCount) return "No results";
  return `${props.currentIndex + 1} of ${props.matchCount}`;
});

async function focusFind() {
  await nextTick();
  findInputRef.value?.focus();
  findInputRef.value?.select();
}

async function openReplace() {
  if (!props.canReplace) return;
  emit("update:replaceOpen", true);
  await nextTick();
  replaceInputRef.value?.focus();
  replaceInputRef.value?.select();
}

/** @param {Event} event */
function inputValue(event) {
  return /** @type {HTMLInputElement} */ (event.target).value;
}

function handleFindKeydown(event) {
  if (event.key === "Enter") {
    event.preventDefault();
    emit(event.shiftKey ? "previous" : "next");
  } else if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}

function handleReplaceKeydown(event) {
  if (event.key === "Enter") {
    event.preventDefault();
    emit(event.metaKey || event.ctrlKey ? "replaceAll" : "replace");
  } else if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}

defineExpose({ focusFind, openReplace });
</script>

<template>
  <!-- Two columns so the find and replace fields line up, with the match
	     arrows above the replace buttons. -->
  <div
    class="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-2"
  >
    <label
      class="relative flex h-9 min-w-0 items-center rounded-md border border-input bg-background focus-within:border-primary"
    >
      <Search
        class="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
      />
      <input
        ref="findInputRef"
        :value="query"
        type="search"
        class="h-full min-w-0 flex-1 bg-transparent pl-9 pr-1 outline-none [&::-webkit-search-cancel-button]:hidden"
        :class="compact ? 'text-base' : 'text-sm'"
        placeholder="Find in transcript"
        aria-label="Find in transcript"
        @input="emit('update:query', inputValue($event))"
        @keydown="handleFindKeydown"
      />
      <span
        v-if="countLabel && !compact"
        class="shrink-0 whitespace-nowrap px-1.5 font-mono text-[11px]"
        :class="matchCount ? 'text-muted-foreground' : 'text-destructive'"
        aria-live="polite"
        >{{ countLabel }}</span
      >
      <!-- Plain find stays simple: just a way into replace. Replace mode
			     swaps that button for the match options. -->
      <div class="flex shrink-0 items-center gap-0.5 pr-1">
        <template v-if="showReplace">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                class="inline-flex h-6 w-6 items-center justify-center rounded border"
                :class="
                  matchCase
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-transparent text-muted-foreground hover:bg-muted'
                "
                :aria-pressed="matchCase"
                @click="emit('update:matchCase', !matchCase)"
              >
                <CaseSensitive class="h-4 w-4" />
                <span class="sr-only">Match case</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">Match case</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                class="inline-flex h-6 w-6 items-center justify-center rounded border"
                :class="
                  wholeWord
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-transparent text-muted-foreground hover:bg-muted'
                "
                :aria-pressed="wholeWord"
                @click="emit('update:wholeWord', !wholeWord)"
              >
                <WholeWord class="h-4 w-4" />
                <span class="sr-only">Match whole word</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">Match whole word</TooltipContent>
          </Tooltip>
        </template>
        <Tooltip v-else-if="canReplace">
          <TooltipTrigger asChild>
            <button
              type="button"
              class="inline-flex h-6 items-center rounded px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              @click="openReplace"
            >
              <!-- Phones: an icon, so the typed text keeps its room. -->
              <ReplaceIcon v-if="compact" class="h-4 w-4" />
              <span :class="compact ? 'sr-only' : ''">Replace</span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">Find and replace (⌘⌥F)</TooltipContent>
        </Tooltip>
      </div>
    </label>

    <div class="flex items-center gap-0.5">
      <span
        v-if="countLabel && compact"
        class="whitespace-nowrap px-1 font-mono text-[11px]"
        :class="matchCount ? 'text-muted-foreground' : 'text-destructive'"
        aria-live="polite"
        >{{ countLabel }}</span
      >
      <template v-if="hasQuery">
        <Button
          variant="ghost"
          size="icon"
          class="h-9 w-8"
          :disabled="!matchCount"
          title="Previous match (Shift+Enter)"
          @click="emit('previous')"
        >
          <ChevronUp class="h-4 w-4" />
          <span class="sr-only">Previous match</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="h-9 w-8"
          :disabled="!matchCount"
          title="Next match (Enter)"
          @click="emit('next')"
        >
          <ChevronDown class="h-4 w-4" />
          <span class="sr-only">Next match</span>
        </Button>
      </template>
      <Button
        v-if="compact || hasQuery || replaceOpen"
        variant="ghost"
        size="icon"
        class="h-9 w-8"
        title="Close (Esc)"
        @click="emit('close')"
      >
        <X class="h-4 w-4" />
        <span class="sr-only">Close find</span>
      </Button>
    </div>

    <template v-if="showReplace">
      <input
        ref="replaceInputRef"
        :value="replacement"
        type="text"
        class="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 outline-none focus:border-primary"
        :class="compact ? 'text-base' : 'text-sm'"
        placeholder="Replace with"
        aria-label="Replace with"
        @input="emit('update:replacement', inputValue($event))"
        @keydown="handleReplaceKeydown"
      />
      <div class="flex items-center gap-1">
        <Button
          :variant="matchCount ? 'outline' : 'ghost'"
          size="sm"
          class="h-9 px-3 text-xs"
          :disabled="!matchCount"
          title="Replace this match (Enter)"
          @click="emit('replace')"
        >
          Replace
        </Button>
        <Button
          :variant="matchCount ? 'default' : 'ghost'"
          size="sm"
          class="h-9 px-3 text-xs"
          :disabled="!matchCount"
          title="Replace every match (⌘/Ctrl+Enter)"
          @click="emit('replaceAll')"
        >
          Replace all
        </Button>
      </div>
    </template>
  </div>
</template>
