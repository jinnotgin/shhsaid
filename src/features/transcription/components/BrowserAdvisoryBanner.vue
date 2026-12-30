<script setup>
import { computed } from "vue";
import { AlertTriangle } from "lucide-vue-next";

const props = defineProps({
  variant: {
    type: String,
    default: "browser",
    validator: (value) =>
      typeof value === "string" &&
      ["browser", "memory", "browser-memory"].includes(value),
  },
  /** A one-line note for page content, instead of the page-wide banner. */
  inline: { type: Boolean, default: false },
  /** Inline only: word the note for live recording. */
  live: { type: Boolean, default: false },
});

const isMemory = computed(() => props.variant !== "browser");

const copy = computed(() =>
  isMemory.value
    ? {
        title: "This device may not have enough memory",
        body: "Local transcription may fail on this device or browser. For best results, switch to Google Chrome on a desktop or laptop.",
      }
    : {
        title: "For best performance, switch to Google Chrome.",
        body: "Transcription in this browser may be significantly slower or less reliable. Google Chrome on a desktop or laptop is recommended.",
      },
);

const inlineCopy = computed(() =>
  isMemory.value
    ? `This device may not have enough memory for ${props.live ? "live recording" : "transcription"}. Google Chrome on a desktop or laptop works best.`
    : `${props.live ? "Live recording" : "Transcription"} may be slow or unreliable in this browser. Switch to Google Chrome for best results.`,
);
</script>

<template>
  <p
    v-if="inline"
    class="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-900"
    role="status"
  >
    <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <span>{{ inlineCopy }}</span>
  </p>
  <div
    v-else
    class="mx-3 mt-3 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
  >
    <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
    <div class="flex-1">
      <p class="font-medium">{{ copy.title }}</p>
      <p class="mt-0.5 text-xs opacity-80">{{ copy.body }}</p>
    </div>
  </div>
</template>
