import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("local folders resolve images and document links, preserve literal source and restore handles, selection and theme", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("unrequested.invalid"))
      requests.push(request.url());
  });
  await page.goto("/tools/md-viewer");
  await page.evaluate(async () => {
    const root = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("markdown-folder-check", { create: true });
    const docs = await root.getDirectoryHandle("docs", { create: true }),
      images = await root.getDirectoryHandle("images", { create: true }),
      code = await root.getDirectoryHandle("code", { create: true });
    const write = async (
      directory: FileSystemDirectoryHandle,
      name: string,
      content: string | Blob,
    ) => {
      const handle = await directory.getFileHandle(name, { create: true });
      const stream = await handle.createWritable();
      await stream.write(content);
      await stream.close();
    };
    await write(
      docs,
      "start.md",
      "# 文件夹笔记\n\n![本地样本](../images/red.png)\n\n[下载原图](../images/red.png)\n\n[第二章](../chapter.md#第二章)\n\n[源代码](../code/sample.ts)\n\n![远程图片](https://unrequested.invalid/image.png)",
    );
    await write(root, "chapter.md", "# 第二章\n\n这是一份本地文件。");
    await write(
      code,
      "sample.ts",
      'const literal = "```\\n# not a heading";\nconsole.log(literal);',
    );
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 2, 2);
    await write(
      images,
      "red.png",
      await new Promise<Blob>((resolve) =>
        canvas.toBlob((blob) => resolve(blob!)),
      ),
    );
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: async () => root,
    });
  });
  await page.getByRole("button", { name: "打开文件夹", exact: true }).click();
  await page.getByRole("button", { name: "start.md", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "本地样本", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .getByRole("img", { name: "本地样本", exact: true })
      .getAttribute("src"),
  ).toMatch(/^blob:/);
  const pending = page.waitForEvent("download");
  await page.getByRole("link", { name: "下载原图", exact: true }).click();
  const image = await pending;
  expect(image.suggestedFilename()).toBe("red.png");
  const bytes = await readFile((await image.path())!);
  expect(bytes.readUInt32BE(16)).toBe(2);
  expect(bytes.readUInt32BE(20)).toBe(2);
  await page.getByRole("link", { name: "第二章", exact: true }).click();
  await expect(page.locator(".markdown-rendered h1")).toHaveText("第二章");
  await expect(page.locator(".document-tabs > div")).toHaveCount(3);
  await page.getByRole("button", { name: "start.md", exact: true }).click();
  await page.getByRole("link", { name: "源代码", exact: true }).click();
  await expect(page.locator(".markdown-rendered .code-block code")).toHaveText(
    'const literal = "```\\n# not a heading";\nconsole.log(literal);',
  );
  await expect(page.locator(".markdown-rendered h1")).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".markdown-desk")).toHaveClass(/dark-desk/);
  await page.getByLabel("预览主题", { exact: true }).selectOption("light");
  await expect(page.locator(".markdown-desk")).not.toHaveClass(/dark-desk/);
  await page.getByLabel("预览主题", { exact: true }).selectOption("dark");
  await page.reload();
  await expect(page.locator(".markdown-desk")).toHaveClass(/dark-desk/);
  await expect(page.locator(".document-tabs > div.active")).toContainText(
    "sample.ts",
  );
  await page.getByRole("button", { name: "恢复上次文件", exact: true }).click();
  await expect(page.locator(".document-tabs > div.active")).toContainText(
    "sample.ts",
  );
  await page.getByRole("button", { name: "start.md", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "本地样本", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "关闭 sample.ts", exact: true })
    .click();
  await page.getByRole("button", { name: "恢复上次文件", exact: true }).click();
  await expect(page.locator(".markdown-status [role=status]")).toContainText(
    "已恢复允许",
  );
  await expect(
    page.getByRole("button", { name: "sample.ts", exact: true }),
  ).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("dropped folder snapshots retain relative raster and sanitized SVG images without requesting external assets", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("unrequested.invalid"))
      requests.push(request.url());
  });
  await page.goto("/tools/md-viewer");
  await page.evaluate(async () => {
    const data = new DataTransfer();
    const files = [
      new File(
        [
          "# 拖入的目录\n\n![矢量图](../images/vector.svg)\n\n[纯文本](../example.txt)",
        ],
        "start.md",
      ),
      new File(
        [
          '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><script>window.__markdownSvgScriptExecuted=true</script><image href="https://unrequested.invalid/external.png"/><rect width="32" height="32" fill="red"/></svg>',
        ],
        "vector.svg",
        { type: "image/svg+xml" },
      ),
      new File(["```\n# 只是文本\n```"], "example.txt"),
    ];
    const paths = [
      "bundle/docs/start.md",
      "bundle/images/vector.svg",
      "bundle/example.txt",
    ];
    files.forEach((file, i) => {
      Object.defineProperty(file, "webkitRelativePath", { value: paths[i] });
      data.items.add(file);
    });
    document.querySelector(".markdown-desk")!.dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: data,
      }),
    );
  });
  await expect(page.locator(".markdown-rendered h1")).toHaveText("拖入的目录");
  await expect(
    page.getByRole("img", { name: "矢量图", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "纯文本", exact: true }).click();
  await expect(page.locator(".markdown-rendered .code-block code")).toHaveText(
    "```\n# 只是文本\n```",
  );
  expect(
    await page.evaluate(() =>
      Reflect.get(window, "__markdownSvgScriptExecuted"),
    ),
  ).not.toBe(true);
  expect(requests).toEqual([]);
  await page.locator(".segmented button").first().click();
  await expect(page.locator(".markdown-rendered")).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".markdown-rendered .code-block")).toBeVisible();
});

test("inactive watched tabs mark updates, preserve source scroll, and recover watching after closing and reopening", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      source: "# watched\n" + "unchanged line\n".repeat(300),
      modified: 1,
    };
    Reflect.set(window, "markdownWatchState", state);
    Object.defineProperty(window, "showOpenFilePicker", {
      value: async () => [
        {
          getFile: async () =>
            new File([state.source], "watched.md", {
              lastModified: state.modified,
            }),
        },
      ],
    });
  });
  await page.goto("/tools/md-viewer");
  await page
    .getByRole("button", { name: "打开并实时跟踪", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Markdown 源码" })
    .evaluate((element) => {
      element.scrollTop = 500;
    });
  await page.evaluate(() => {
    const state = Reflect.get(window, "markdownWatchState");
    state.source += "\nextra line";
    state.modified++;
  });
  await expect(
    page.getByRole("textbox", { name: "Markdown 源码" }),
  ).toHaveValue(/extra line/);
  expect(
    await page
      .getByRole("textbox", { name: "Markdown 源码" })
      .evaluate((element) => element.scrollTop),
  ).toBe(500);
  await page.getByRole("button", { name: "新建文档", exact: true }).click();
  await page.evaluate(() => {
    const state = Reflect.get(window, "markdownWatchState");
    state.source = "# externally updated";
    state.modified++;
  });
  await expect(
    page.getByRole("button", { name: "watched.md（已更新）", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "watched.md（已更新）", exact: true })
    .click();
  await expect(page.locator(".markdown-rendered h1")).toHaveText(
    "externally updated",
  );
  await expect(
    page.getByRole("button", { name: "watched.md", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "关闭 watched.md", exact: true })
    .click();
  await page.getByRole("button", { name: "恢复关闭标签", exact: true }).click();
  await page.evaluate(() => {
    const state = Reflect.get(window, "markdownWatchState");
    state.source = "# reopened watching";
    state.modified++;
  });
  await expect(page.locator(".markdown-rendered h1")).toHaveText(
    "reopened watching",
  );
});
