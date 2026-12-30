<script setup>
import { BUILD_REVISION } from "@/lib/config.js";
</script>

<!-- Sits at the end of a view's scroll content rather than pinned to the
     window, so it only shows once the reader scrolls to the bottom. -->
<template>
  <footer
    class="flex shrink-0 items-center justify-between border-t border-border bg-card px-4 py-2 text-xs text-muted-foreground sm:px-5"
  >
    <span>
      Made by
      <a
        href="https://itsjin.com"
        target="_blank"
        rel="noopener noreferrer"
        class="font-medium text-foreground underline underline-offset-2 hover:text-primary"
        >Jin</a
      >
    </span>
    <a
      href="https://github.com/jinnotgin/shhsaid"
      target="_blank"
      rel="noopener noreferrer"
      title="View shhsaid on GitHub"
      class="rounded-sm font-mono underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >{{ BUILD_REVISION || "GitHub" }}</a
    >
  </footer>
</template>
