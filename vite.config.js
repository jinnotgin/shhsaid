import path from "node:path";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { execFileSync } from "node:child_process";
import { siteUrlMeta } from "./scripts/siteUrlMeta.js";
import { dropOrtWasm } from "./scripts/dropOrtWasm.js";

function buildRevision() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // Source archives may have no Git metadata.
    return "";
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    tailwindcss(),
    // Absolute share-image URLs and a canonical link when VITE_SITE_URL is set.
    siteUrlMeta(loadEnv(mode, process.cwd(), "").VITE_SITE_URL),
    // Drop ONNX Runtime's 24-28 MB WASM files; they load from jsDelivr at runtime.
    dropOrtWasm(),
  ],
  define: {
    __BUILD_REVISION__: JSON.stringify(buildRevision()),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  // Keep onnxruntime-web out of dependency pre-bundling, which breaks how it
  // locates its WASM loader.
  optimizeDeps: {
    exclude: ["onnxruntime-web"],
  },
  // Model workers are ES modules so they can import onnxruntime-web.
  worker: {
    format: "es",
    optimizeDeps: {
      exclude: ["onnxruntime-web"],
    },
  },
}));
