import test from "node:test";
import assert from "node:assert/strict";
import {
  collectMarkdownDirectory,
  collectMarkdownDrop,
  resolveMarkdownPath,
  type MarkdownDirectoryHandle,
  type MarkdownFileHandle,
} from "../src/lib/markdown-files";

test("local Markdown paths resolve encoded sibling resources without escaping the selected root", () => {
  assert.deepEqual(
    resolveMarkdownPath("docs/第一章.md", "../images/a%20b.png#预览"),
    { path: "images/a b.png", hash: "预览" },
  );
  assert.deepEqual(
    resolveMarkdownPath(
      "docs/第一章.md",
      "./second.md?view=1#%E4%B8%AD%E6%96%87",
    ),
    { path: "docs/second.md", hash: "中文" },
  );
  for (const href of [
    "../../outside.md",
    "%2e%2e/%2e%2e/secret",
    "/etc/passwd",
    "\\root\\a.png",
    "//example.com/a.png",
    "https://example.com/a.png",
    "data:image/svg+xml,test",
    "%00.png",
    "%zz",
  ])
    assert.equal(resolveMarkdownPath("docs/first.md", href), null, href);
});

test("native directory collection retains relative image handles, descends recursively and skips dependency directories", async () => {
  const file = (name: string, value: string) => ({
    kind: "file" as const,
    name,
    getFile: async () => new File([value], name),
  });
  const directory = (
    name: string,
    entries: (
      MarkdownDirectoryHandle | (MarkdownFileHandle & { name: string })
    )[],
  ): MarkdownDirectoryHandle => ({
    kind: "directory",
    name,
    async *values() {
      yield* entries;
    },
  });
  const source = file("start.md", "# start"),
    image = file("a.png", "image");
  const entries = await collectMarkdownDirectory(
    directory("root", [
      directory("docs", [source]),
      directory("images", [image]),
      directory("node_modules", [file("ignored.md", "# skip")]),
    ]),
  );
  assert.deepEqual(
    entries.map((entry) => entry.path),
    ["docs/start.md", "images/a.png"],
  );
  assert.equal(entries[0].handle, source);
  assert.equal(entries[1].handle, image);
});

test("legacy folder drops read every directory batch and synthetic drops fall back to captured files", async () => {
  const children = Array.from({ length: 101 }, (_, index) => ({
    name: `${index}.md`,
    isFile: true,
    isDirectory: false,
    file(resolve: (file: File) => void) {
      resolve(new File(["# local"], `${index}.md`));
    },
  }));
  let batch = 0;
  const root = {
    name: "notes",
    isFile: false,
    isDirectory: true,
    createReader() {
      return {
        readEntries(resolve: (entries: typeof children) => void) {
          resolve(
            batch++ === 0
              ? children.slice(0, 100)
              : batch === 2
                ? children.slice(100)
                : [],
          );
        },
      };
    },
  };
  const data = {
    files: [],
    items: [{ kind: "file", webkitGetAsEntry: () => root }],
  } as unknown as DataTransfer;
  const result = await collectMarkdownDrop(data);
  assert.equal(result.length, 101);
  assert.equal(result[100].path, "notes/100.md");
  const snapshot = new File(["# captured"], "local.md");
  const flat = await collectMarkdownDrop({
    files: [snapshot],
    items: [{ kind: "file", getAsFileSystemHandle: async () => null }],
  } as unknown as DataTransfer);
  assert.equal(flat[0].file, snapshot);
});
