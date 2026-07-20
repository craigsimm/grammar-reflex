import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

async function builtJavaScript() {
  const roots = [new URL("../dist/server/", import.meta.url), new URL("../dist/client/assets/", import.meta.url)];
  const files = [];
  for (const root of roots) {
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".js")) files.push(path.join(entry.parentPath, entry.name));
    }
  }
  return (await Promise.all(files.map((file) => readFile(file, "utf8")))).join("\n");
}

test("production output contains Grammar Reflex and no starter preview", async () => {
  const output = await builtJavaScript();
  assert.match(output, /Grammar Reflex/);
  assert.match(output, /Sign in with ChatGPT/);
  assert.match(output, /Make useful Japanese phrases automatic|collection-based Japanese phrase recall/);
  assert.doesNotMatch(output, /react-loading-skeleton|Your site is taking shape|Codex is working/);
});
