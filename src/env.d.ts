/// <reference types="vite/client" />

declare const __BUILD_REVISION__: string;

declare module "*.vue" {
  import type { DefineComponent } from "vue";

  const component: DefineComponent<{}, {}, any>;
  export default component;
}
