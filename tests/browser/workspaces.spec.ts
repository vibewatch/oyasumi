import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { tools } from "../../src/lib/catalog";

async function downloadFile(page: Page, name: string | RegExp) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return file;
}

test("catalog filters, search, navigation, and responsive layout", async ({
  page,
}) => {
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: /小小工具/ })).toBeVisible();
  await expect(page.locator(".tool-card")).toHaveCount(15);
  await page.getByRole("button", { name: "动画 1", exact: true }).click();
  await expect(page.locator(".tool-card")).toHaveCount(1);
  await page.getByRole("button", { name: "全部工具 15", exact: true }).click();
  await page.getByRole("textbox", { name: "搜索工具" }).fill("气泡");
  await expect(page.locator(".tool-card")).toHaveCount(1);
  await page.getByRole("button", { name: "清除搜索" }).click();
  await page.screenshot({
    path: "test-results/catalog-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const heading = await page
    .getByRole("heading", { name: /小小工具/ })
    .boundingBox();
  expect(heading!.height).toBeLessThan(145);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/catalog-mobile.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: /漫画分镜生成器/ }).click();
  await expect(page).toHaveURL(/komawari/);
});

test("every tool route opens without application errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const tool of tools) {
    await page.goto(`/tools/${tool.id}`);
    await expect(
      page.getByRole("heading", { name: tool.name, exact: true }),
    ).toBeVisible();
    await expect(page.locator(".workspace-loading")).toHaveCount(0);
    if (
      [
        "haikeigacha",
        "rokehan",
        "worldgacha",
        "comicmodeler",
        "posegacha",
      ].includes(tool.id)
    ) {
      await expect(page.locator(".scene-viewport canvas")).toBeVisible();
      await expect(page.locator(".scene-error")).toHaveCount(0);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

test("panel generation, selection, mutation, persistence, SVG and PNG exports", async ({
  page,
}) => {
  await page.goto("/tools/komawari");
  await expect(page.locator(".layout-card")).toHaveCount(12);
  const before = await page.locator(".layout-card").first().innerHTML();
  await page.getByRole("button", { name: "生成新一批方案" }).click();
  expect(await page.locator(".layout-card").first().innerHTML()).not.toEqual(
    before,
  );
  await page.getByRole("button", { name: "选择分镜 3", exact: true }).click();
  await page.getByRole("button", { name: "以此方案继续变异" }).click();
  await expect(page.getByText("正在变异选中方案")).toBeVisible();
  await page.getByRole("button", { name: "选择分镜 4", exact: true }).click();
  const remix = await page
    .getByRole("img", { name: "选中的漫画分镜布局" })
    .innerHTML();
  await page.getByRole("button", { name: "以此方案继续变异" }).click();
  await expect(
    page.getByRole("img", { name: "选中的漫画分镜布局" }),
  ).toHaveJSProperty("innerHTML", remix);
  const svg = await downloadFile(page, "SVG");
  expect(svg.suggestedFilename()).toMatch(/\.svg$/);
  const png = await downloadFile(page, "PNG");
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  const seed = await page.getByLabel("随机种子", { exact: true }).inputValue();
  await page.reload();
  await expect(page.getByLabel("随机种子", { exact: true })).toHaveValue(seed);
});

test("bubble text is escaped and draggable tail changes exported geometry", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await page
    .getByLabel("对白", { exact: true })
    .fill('<script>alert("no")</script>');
  await page.getByRole("button", { name: "爆炸", exact: true }).click();
  const preview = page.getByRole("img", { name: "对白气泡预览" });
  await expect(preview).toContainText('<script>alert("no")</script>');
  const before = await preview.innerHTML();
  const bounds = await preview.boundingBox();
  await page.mouse.click(
    bounds!.x + bounds!.width * 0.8,
    bounds!.y + bounds!.height * 0.9,
  );
  expect(await preview.innerHTML()).not.toEqual(before);
  await downloadFile(page, "PNG");
});

test("effects can be layered and exported", async ({ page }) => {
  await page.goto("/tools/koukasen");
  await page.getByRole("button", { name: /添加图层/ }).click();
  await expect(page.locator(".layer-row")).toHaveCount(2);
  await page.getByLabel("效果类型").selectOption("Hearts");
  await expect(page.locator(".layer-row.active")).toContainText("爱心");
  await downloadFile(page, "SVG");
});

test("lettering supports individual character edits", async ({ page }) => {
  await page.goto("/tools/giongo");
  await page.getByLabel("拟声文字").fill("BOOM!");
  await expect(page.locator(".character-buttons button")).toHaveCount(5);
  await page
    .getByRole("button", { name: "编辑第 2 个字", exact: true })
    .click();
  await page.getByLabel("单字旋转", { exact: true }).press("End");
  await expect(
    page
      .getByRole("img", { name: "拟声字预览" })
      .locator('[data-letter-index="1"]'),
  ).toHaveAttribute("transform", /70/);
  await downloadFile(page, "PNG");
});

test("scripts paginate, framing can be edited, and project export works", async ({
  page,
}) => {
  await page.goto("/tools/comicalizer");
  await expect(page.locator(".canvas-toolbar")).toContainText("1 / 2");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page.locator(".canvas-toolbar")).toContainText("2 / 2");
  await page.getByLabel("镜头景别").selectOption("Close-up");
  await page.getByLabel("当前画格对白").fill("An edited line.");
  await expect(page.getByRole("img", { name: "生成的漫画分镜" })).toContainText(
    "An edited line.",
  );
  await page.getByRole("button", { name: "锁定构图", exact: true }).click();
  await expect(page.getByRole("button", { name: "构图已锁定" })).toBeVisible();
  const project = await downloadFile(page, "保存项目");
  expect(project.suggestedFilename()).toBe("comicalizer.json");
});

test("3D modeler transforms primitives and exports real GLB and OBJ models", async ({
  page,
}) => {
  await page.goto("/tools/comicmodeler");
  await expect(page.locator(".scene-viewport canvas")).toBeVisible();
  await page.getByRole("button", { name: "球体", exact: true }).click();
  await page.getByLabel("位置 X", { exact: true }).fill("2");
  await expect(page.getByLabel("位置 X", { exact: true })).toHaveValue("2");
  const glb = await downloadFile(page, "GLB");
  expect(glb.suggestedFilename()).toBe("oyasumi-scene.glb");
  const glbBytes = await readFile((await glb.path())!);
  expect(glbBytes.subarray(0, 4).toString()).toBe("glTF");
  const obj = await downloadFile(page, "OBJ");
  expect(obj.suggestedFilename()).toBe("oyasumi-scene.obj");
  await page.screenshot({ path: "test-results/modeler.png", fullPage: true });
});

test("Markdown watches local changes and generates stable duplicate heading anchors", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = { source: "# Watched\n\n## Same\n\n## Same", modified: 1 };
    Object.defineProperty(window, "testWatch", { value: state });
    Object.defineProperty(window, "showOpenFilePicker", {
      value: async () => [
        {
          getFile: async () =>
            new File([state.source], "watched.md", {
              type: "text/markdown",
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
  await expect(page.locator(".markdown-rendered h1")).toHaveText("Watched");
  await expect(page.locator(".markdown-rendered h2").nth(0)).toHaveAttribute(
    "id",
    "same",
  );
  await expect(page.locator(".markdown-rendered h2").nth(1)).toHaveAttribute(
    "id",
    "same-1",
  );
  await page.evaluate(() => {
    const state = (
      window as unknown as { testWatch: { source: string; modified: number } }
    ).testWatch;
    state.source = "# Updated from another app";
    state.modified++;
  });
  await expect(page.locator(".markdown-rendered h1")).toHaveText(
    "Updated from another app",
  );
});

test("location scouting loads real-footprint responses and reports attribution", async ({
  page,
}) => {
  await page.route("https://overpass-api.de/api/interpreter", (route) =>
    route.fulfill({
      json: {
        elements: [
          {
            type: "way",
            id: 123,
            tags: { building: "yes", height: "12" },
            geometry: [
              { lat: 35.6595, lon: 139.7005 },
              { lat: 35.6596, lon: 139.7005 },
              { lat: 35.6596, lon: 139.7006 },
              { lat: 35.6595, lon: 139.7006 },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/tools/rokehan");
  await expect(page.getByText("虚构示例 · 尚未加载真实地图")).toBeVisible();
  await page.getByRole("button", { name: "加载此处建筑" }).click();
  await expect(page.locator(".status-message")).toContainText(
    "已加载 1 个真实建筑轮廓",
  );
  await expect(page.locator(".map-note")).toContainText("使用真实地图轮廓");
});

test("Markdown handles tabs, safe rendering, headings, and local downloads", async ({
  page,
}) => {
  await page.goto("/tools/md-viewer");
  await page
    .getByRole("textbox", { name: "Markdown 源码" })
    .fill(
      "# New idea\n\n<script>window.hacked=true</script>\n\n| A | B |\n| - | - |\n| 1 | 2 |",
    );
  await expect(page.locator(".markdown-rendered h1")).toHaveText("New idea");
  await expect(page.locator(".markdown-rendered table")).toBeVisible();
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  await page.getByRole("button", { name: "新建文档" }).click();
  await expect(page.locator(".document-tabs > div")).toHaveCount(2);
  await downloadFile(page, "MD");
});

test("PDF imports, preview, reorder, annotation, deletion, undo, and output", async ({
  page,
}) => {
  const document = await PDFDocument.create();
  document.addPage([200, 300]);
  document.addPage([400, 500]);
  await page.goto("/tools/pdf-editor");
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await document.save()),
  });
  await expect(page.locator(".pdf-page-item")).toHaveCount(2);
  await expect(page.locator(".pdf-preview canvas")).toHaveAttribute(
    "width",
    "600",
  );
  await page.getByRole("button", { name: "上移第 2 页" }).click();
  await page.getByRole("button", { name: "添加文字注释" }).click();
  await page.getByLabel("注释文字").fill("你好，中文 PDF");
  await expect(page.locator(".preview-error")).toHaveCount(0);
  await page.getByRole("button", { name: "删除第 2 页" }).click();
  await expect(page.locator(".pdf-page-item")).toHaveCount(1);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".pdf-page-item")).toHaveCount(2);
  const output = await downloadFile(page, "下载 PDF");
  expect(output.suggestedFilename()).toBe("oyasumi-document.pdf");
});

test("thumbnail text, selection, format and PNG export", async ({ page }) => {
  await page.goto("/tools/thumbgacha");
  await page.getByLabel("标题", { exact: true }).fill("A NEW IDEA");
  await page
    .getByLabel("尺寸规格", { exact: true })
    .selectOption("Steam capsule");
  await page.getByRole("button", { name: "选择封面 4", exact: true }).click();
  await expect(page.getByRole("img", { name: "选中的封面设计" })).toContainText(
    "A NEW IDEA",
  );
  await downloadFile(page, "PNG");
});

test("animation changes pixels over time and exports sprite sheet and project", async ({
  page,
}) => {
  await page.goto("/tools/yurashie");
  await expect(page.locator(".animation-stage canvas")).toBeVisible();
  const first = await page
    .locator(".animation-stage canvas")
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.waitForTimeout(700);
  const second = await page
    .locator(".animation-stage canvas")
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  expect(first).not.toEqual(second);
  await downloadFile(page, "12 帧 PNG 精灵图");
  const project = await downloadFile(page, "保存项目");
  expect(project.suggestedFilename()).toBe("wiggle-project.json");
});

test("mobile workspaces stay within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of [
    "komawari",
    "fukidashi",
    "koukasen",
    "comicmodeler",
    "md-viewer",
    "pdf-editor",
    "yurashie",
  ]) {
    await page.goto(`/tools/${slug}`);
    await expect(page.locator(".workspace-loading")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `${slug} should not overflow`,
    ).toBe(true);
  }
});
