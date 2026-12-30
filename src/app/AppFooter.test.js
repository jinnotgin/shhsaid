import { expect, it } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import AppFooter from "./AppFooter.vue";

it("links the build revision directly to the GitHub project", async () => {
  const html = await renderToString(h(AppFooter));
  expect(html).toMatch(
    /href="https:\/\/github\.com\/jinnotgin\/shhsaid"[^>]*>(?:[a-f0-9]{7,}|GitHub)<\/a>/,
  );
  expect(html).not.toContain("<button");
});
