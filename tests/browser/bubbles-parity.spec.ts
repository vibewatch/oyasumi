import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import UPNG from "upng-js";
async function setSlider(page: Page, label: string, value: number) {
  await page.getByLabel(label, { exact: true }).evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, String(value));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

test("bubble typography and paint export real bold paths, colored text, tone pixels, shadows and exterior rays", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "普通对白", exact: true }).click();
  await page.getByLabel("对白", { exact: true }).fill("创作中的对白");
  const glyph = page
      .locator('.bubble-editor [data-bubble-text="path"] path')
      .first(),
    regular = await glyph.getAttribute("d");
  await page.getByLabel("粗体文字", { exact: true }).check();
  expect(await glyph.getAttribute("d")).not.toBe(regular);
  await setSlider(page, "行间距", 70);
  await setSlider(page, "字间距", 30);
  await page.getByLabel("文字颜色", { exact: true }).evaluate((element) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, "#bc2222");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(
    page.getByLabel("自动文字颜色", { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.locator('.bubble-editor [data-bubble-text="path"]'),
  ).toHaveAttribute("fill", "#bc2222");
  await page.getByLabel("网点填充", { exact: true }).check();
  await page.getByLabel("气泡投影", { exact: true }).check();
  await setSlider(page, "阴影模糊", 10);
  await page.getByLabel("外侧集中线", { exact: true }).check();
  const preview = page.locator(".bubble-editor"),
    body = preview
      .locator('g[role="img"] > path:not([data-bubble-art])')
      .first(),
    bounds = await body.evaluate((element) => {
      const box = (element as SVGGraphicsElement).getBBox();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });
  await expect(preview.locator("pattern")).toHaveCount(1);
  await expect(preview.locator("feGaussianBlur")).toHaveCount(1);
  const aside = page.locator(".bubble-layout > aside");
  await aside
    .getByLabel("位图倍率（PNG／JPEG）", { exact: true })
    .selectOption("1");
  const svgPending = page.waitForEvent("download");
  await aside.getByRole("button", { name: "SVG", exact: true }).click();
  const vector = await svgPending,
    svg = (await readFile((await vector.path())!)).toString(),
    [left, top, width, height] = svg
      .match(/viewBox="([^"]+)"/)![1]
      .split(" ")
      .map(Number);
  expect(svg).not.toContain("<text");
  expect(svg).toContain("feGaussianBlur");
  expect(svg).toContain('data-bubble-art="ink"');
  await page.getByLabel("SVG 文字转路径", { exact: true }).uncheck();
  const editablePending = page.waitForEvent("download");
  await aside.getByRole("button", { name: "SVG", exact: true }).click();
  const editable = await editablePending,
    editableSvg = (await readFile((await editable.path())!)).toString();
  expect(editableSvg).toContain("<text");
  expect(editableSvg).toContain("创作中的对白");
  await expect(preview.locator('[data-bubble-text="path"]')).toHaveCount(1);
  const pngPending = page.waitForEvent("download");
  await aside.getByRole("button", { name: "PNG", exact: true }).click();
  const image = await pngPending,
    png = UPNG.decode(
      new Uint8Array(await readFile((await image.path())!)).buffer,
    ),
    pixels = new Uint8Array(UPNG.toRGBA8(png)[0]);
  expect([png.width, png.height]).toEqual([
    Math.ceil(width),
    Math.ceil(height),
  ]);
  expect(
    pixels.some(
      (value, i) =>
        i % 4 === 0 &&
        value > 150 &&
        pixels[i + 1] < 80 &&
        pixels[i + 2] < 80 &&
        pixels[i + 3] > 200,
    ),
  ).toBe(true);
  let dark = 0,
    white = 0;
  const px = Math.round(
      ((bounds.x + bounds.width * 0.2 - left) / width) * png.width,
    ),
    py = Math.round(((245 - top) / height) * png.height);
  for (let y = py - 8; y < py + 8; y++)
    for (let x = px - 8; x < px + 8; x++) {
      const i = (y * png.width + x) * 4;
      if (pixels[i] < 80 && pixels[i + 3] > 240) dark++;
      if (
        pixels[i] > 240 &&
        pixels[i + 1] > 240 &&
        pixels[i + 2] > 240 &&
        pixels[i + 3] > 240
      )
        white++;
    }
  expect(dark).toBeGreaterThan(5);
  expect(white).toBeGreaterThan(5);
  expect(
    pixels.some((value, i) => i % 4 === 3 && value > 10 && value < 230),
  ).toBe(true);
  await page.getByLabel("对白", { exact: true }).fill("甲乙12\n丙");
  await page.getByLabel("竖排文字", { exact: true }).check();
  await setSlider(page, "每行字数", 0);
  const verticalGlyphs = preview.locator('[data-bubble-text="path"]');
  await expect(verticalGlyphs).toHaveCount(4);
  const topY = await verticalGlyphs
    .last()
    .evaluate((element) => (element as SVGGraphicsElement).getBBox().y);
  await page.getByLabel("竖排各列对齐", { exact: true }).selectOption("center");
  expect(
    await verticalGlyphs
      .last()
      .evaluate((element) => (element as SVGGraphicsElement).getBBox().y),
  ).toBeGreaterThan(topY);
  await page.getByLabel("竖排数字与标点组合", { exact: true }).uncheck();
  await expect(verticalGlyphs).toHaveCount(5);
});

test("bubble fine styles render actual cracks, brush ink, haze grains and radial decoration in portable PNG and SVG", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: "操作点（H）", exact: true })
    .uncheck();
  await page.getByLabel("根部随尖端指向", { exact: true }).check();
  await setSlider(page, "尾巴指向", 0);
  await setSlider(page, "尾巴长度", 180);
  expect(
    Number(await page.getByLabel("尾巴指向", { exact: true }).inputValue()),
  ).toBe(0);
  expect(
    Number(await page.getByLabel("尾巴长度", { exact: true }).inputValue()),
  ).toBe(180);
  const sharp = await page
    .locator('.bubble-editor g[role="img"] > path')
    .first()
    .getAttribute("d");
  const sharpSvg = await page
    .locator(".bubble-editor")
    .evaluate((element) => new XMLSerializer().serializeToString(element));
  await setSlider(page, "尾巴根部平滑", 100);
  const smooth = await page
    .locator('.bubble-editor g[role="img"] > path')
    .first()
    .getAttribute("d");
  expect(smooth).not.toBe(sharp);
  expect(smooth).toContain("Q");
  const smoothSvg = await page
    .locator(".bubble-editor")
    .evaluate((element) => new XMLSerializer().serializeToString(element));
  const changedPixels = await page.evaluate(
    async ([sharp, smooth]) => {
      const render = async (source: string) => {
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 700;
        canvas.height = 520;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const first = await render(sharp),
        second = await render(smooth);
      let changed = 0;
      for (let i = 0; i < first.length; i += 4)
        if (
          [0, 1, 2, 3].some(
            (offset) => Math.abs(first[i + offset] - second[i + offset]) > 20,
          )
        )
          changed++;
      return changed;
    },
    [sharpSvg, smoothSvg],
  );
  expect(changedPixels).toBeGreaterThan(20);
  await page.getByRole("button", { name: "裂纹", exact: true }).click();
  const first = await page.locator(".bubble-editor > g").first().innerHTML();
  await setSlider(page, "裂纹分支", 100);
  expect(await page.locator(".bubble-editor > g").first().innerHTML()).not.toBe(
    first,
  );
  await page.getByRole("button", { name: "毛笔", exact: true }).click();
  const ink = page.locator('.bubble-editor [data-bubble-art="ink"]');
  await expect(ink).toHaveCount(1);
  const wet = await ink.getAttribute("d");
  await setSlider(page, "飞白", 100);
  expect(await ink.getAttribute("d")).not.toBe(wet);
  await page.getByRole("button", { name: "气场", exact: true }).click();
  const grains = page.locator('.bubble-editor [data-bubble-art="grain"]');
  const dense = await grains.count();
  expect(dense).toBeGreaterThan(100);
  await setSlider(page, "雾气密度", 10);
  expect(await grains.count()).toBeLessThan(dense);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "8 种组合 ZIP", exact: true }).click();
  const download = await pending,
    files = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  const source = strFromU8(files["轮廓-无文字.svg"]);
  expect(source).toContain('data-bubble-art="grain"');
  const png = UPNG.decode(files["轮廓-无文字.png"].slice().buffer),
    pixels = new Uint8Array(UPNG.toRGBA8(png)[0]);
  expect(
    pixels.some((value, i) => i % 4 === 3 && value > 10 && value < 240),
  ).toBe(true);
  expect(pixels[3]).toBe(0);
  await page.getByRole("button", { name: "闪光", exact: true }).click();
  const rays = await ink.getAttribute("d");
  await setSlider(page, "闪光线数", 30);
  expect(await ink.getAttribute("d")).not.toBe(rays);
  await page.getByRole("button", { name: "闪耀", exact: true }).click();
  await expect(
    page.locator('.bubble-editor [data-bubble-art="bubble"]'),
  ).toHaveCount(28);
  await setSlider(page, "装饰气泡数量", 8);
  await expect(
    page.locator('.bubble-editor [data-bubble-art="bubble"]'),
  ).toHaveCount(8);
});

test("bubble line modes export transparent double bands and retain pressure, egg shaping and undoable seeded redraws", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "普通对白", exact: true }).click();
  await page.getByRole("button", { name: "删除尾巴", exact: true }).click();
  await page.getByLabel("操作点（H）", { exact: true }).uncheck();
  await page.getByLabel("导出包含文字", { exact: true }).uncheck();
  await page.getByLabel("边框随文字自适应", { exact: true }).uncheck();
  await setSlider(page, "气泡本体宽度", 350);
  await setSlider(page, "气泡本体高度", 180);
  await setSlider(page, "大小变化", 0);
  await setSlider(page, "线条粗细", 10);
  await page.getByLabel("仅轮廓", { exact: true }).check();
  await page.getByLabel("线条样式", { exact: true }).selectOption("double");
  const aside = page.locator(".bubble-layout > aside"),
    stroke = page.locator('.bubble-editor > g [data-bubble-art="stroke"]'),
    body = page
      .locator('.bubble-editor g[role="img"] > path:not([data-bubble-art])')
      .first();
  await expect(stroke).toHaveCount(1);
  await aside
    .getByLabel("位图倍率（PNG／JPEG）", { exact: true })
    .selectOption("1");
  const pending = page.waitForEvent("download");
  await aside.getByRole("button", { name: "PNG", exact: true }).click();
  const download = await pending,
    png = UPNG.decode(
      new Uint8Array(await readFile((await download.path())!)).buffer,
    ),
    rgba = new Uint8Array(UPNG.toRGBA8(png)[0]);
  expect(rgba[(245 * png.width + 516) * 4 + 3]).toBeGreaterThan(240);
  expect(rgba[(245 * png.width + 533) * 4 + 3]).toBeGreaterThan(240);
  expect(rgba[(245 * png.width + 525) * 4 + 3]).toBe(0);
  expect(rgba[3]).toBe(0);
  for (const style of ["tapered", "handdrawn", "brush"]) {
    await page.getByLabel("线条样式", { exact: true }).selectOption(style);
    await setSlider(page, "线条笔压", 0);
    const regular = await stroke.getAttribute("d");
    await setSlider(page, "线条笔压", 100);
    const pressure = await stroke.getAttribute("d");
    expect(pressure).not.toBe(regular);
    await page.getByRole("button", { name: "只重描手绘", exact: true }).click();
    expect(await stroke.getAttribute("d")).not.toBe(pressure);
  }
  await page.getByLabel("线条样式", { exact: true }).selectOption("solid");
  await expect(stroke).toHaveCount(0);
  const oval = await body.getAttribute("d");
  await setSlider(page, "蛋形偏移", 50);
  expect(await body.getAttribute("d")).not.toBe(oval);
  await setSlider(page, "轮廓摆动", 100);
  await setSlider(page, "手绘重描强度", 100);
  const drawn = await body.getAttribute("d");
  await page.getByRole("button", { name: "只重描手绘", exact: true }).click();
  expect(await body.getAttribute("d")).not.toBe(drawn);
  await aside.getByRole("button", { name: "撤销", exact: true }).click();
  expect(await body.getAttribute("d")).toBe(drawn);
  await page.getByRole("button", { name: "水平翻转", exact: true }).click();
  expect(await body.getAttribute("d")).not.toBe(drawn);
  await page.getByRole("button", { name: "水平翻转", exact: true }).click();
  expect(await body.getAttribute("d")).toBe(drawn);
  await page.getByRole("button", { name: "旁白", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "删除尾巴", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("尾巴类型", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "广播", exact: true }).click();
  await expect(page.getByLabel("尾巴类型", { exact: true })).toHaveValue(
    "Lightning",
  );
  await expect(page.getByLabel("线条样式", { exact: true })).toHaveValue(
    "double",
  );
  const broadcast = await body.getAttribute("d");
  await setSlider(page, "声调强度", 100);
  expect(await body.getAttribute("d")).not.toBe(broadcast);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("声调强度", { exact: true })).toHaveValue("100");
});

test("bubble workshop creates real batches and contact sheets, infers scripts and restores favorites without replacing dialogue", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("对白", { exact: true }).fill("变异样本");
  await page.getByLabel("边框随文字自适应", { exact: true }).uncheck();
  await setSlider(page, "气泡本体宽度", 350);
  await setSlider(page, "气泡本体高度", 180);
  await setSlider(page, "轮廓旋转", 37);
  await page
    .getByRole("button", { name: "从当前轮廓变异", exact: true })
    .click();
  await expect(page.locator(".bubble-candidate-grid > button")).toHaveCount(12);
  const candidate = await page
    .locator(".bubble-candidate-grid svg")
    .first()
    .getAttribute("viewBox");
  await page
    .getByRole("button", { name: "采用气泡方案 1", exact: true })
    .click();
  await expect(page.locator(".bubble-editor")).toHaveAttribute(
    "viewBox",
    candidate!,
  );
  await page.getByLabel("收藏名称", { exact: true }).fill("角色甲");
  await page.getByRole("button", { name: "收藏当前样式", exact: true }).click();
  await page.getByLabel("对白", { exact: true }).fill("保留这句新对白");
  await page.reload();
  await setSlider(page, "气泡本体宽度", 500);
  await page.getByRole("button", { name: "角色甲", exact: true }).click();
  await expect(page.getByLabel("对白", { exact: true })).toHaveValue(
    "保留这句新对白",
  );
  await expect(page.getByLabel("气泡本体宽度", { exact: true })).toHaveValue(
    "350",
  );
  await expect(page.getByLabel("气泡本体高度", { exact: true })).toHaveValue(
    "180",
  );
  await expect(page.getByLabel("轮廓旋转", { exact: true })).toHaveValue("37");
  await page
    .getByLabel("台本（每行一句）", { exact: true })
    .fill("（想法！！）\n【旁白】\n『通讯』\n开始！？");
  await page
    .getByRole("button", { name: "从台本生成方案", exact: true })
    .click();
  await expect(page.locator(".bubble-candidate-grid > button")).toHaveCount(4);
  await expect(
    page.locator(".bubble-candidate-grid > button").first(),
  ).toContainText("思考");
  await page
    .getByRole("button", { name: "采用气泡方案 3", exact: true })
    .click();
  await expect(page.getByLabel("对白", { exact: true })).toHaveValue("通讯");
  const batchPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "批量 PNG／SVG ZIP", exact: true })
    .click();
  const batch = await batchPending,
    files = unzipSync(new Uint8Array(await readFile((await batch.path())!)));
  expect(Object.keys(files)).toHaveLength(8);
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith(".svg")) {
      expect(strFromU8(bytes)).toContain('data-bubble-text="path"');
      expect(strFromU8(bytes)).not.toContain("<text");
    } else {
      const png = UPNG.decode(bytes.slice().buffer);
      expect(png.width).toBeGreaterThan(0);
      const pixels = new Uint8Array(UPNG.toRGBA8(png)[0]);
      expect(pixels.some((value, i) => i % 4 === 3 && value > 200)).toBe(true);
    }
  }
  const sheetPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "保存方案联系表", exact: true })
    .click();
  const sheet = await sheetPending,
    png = UPNG.decode(
      new Uint8Array(await readFile((await sheet.path())!)).buffer,
    );
  expect(png.width).toBe(1120);
  expect(png.height).toBe(220);
});

test("bubble page composition preserves background dimensions, live text edits, one-step drag history and clean actual exports", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "打开页面排版", exact: true }).click();
  const background = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#4288cc";
    ctx.fillRect(0, 0, 640, 480);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const section = page.locator(".bubble-page-section");
  await section.locator('input[type="file"]').setInputFiles({
    name: "background.png",
    mimeType: "image/png",
    buffer: Buffer.from(background, "base64"),
  });
  await expect(page.locator(".bubble-page-canvas")).toHaveAttribute(
    "viewBox",
    "0 0 640 480",
  );
  await page.getByLabel("对白", { exact: true }).fill("第一句");
  await page
    .getByRole("button", { name: "添加气泡到页面", exact: true })
    .click();
  const bubble = section.getByRole("button", {
    name: "页面气泡 1",
    exact: true,
  });
  await expect(bubble).toContainText("第一句");
  await page.getByLabel("对白", { exact: true }).fill("同步修改");
  await expect(bubble).toContainText("同步修改");
  // Commit the live edit by selecting the bubble before measuring drag history.
  await bubble.focus();
  await page.keyboard.press("Enter");
  await bubble.scrollIntoViewIfNeeded();
  const before = await bubble.locator(":scope > g").getAttribute("transform"),
    bounds = (await bubble.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 35,
    bounds.y + bounds.height / 2 + 20,
    { steps: 4 },
  );
  await page.mouse.up();
  const after = await bubble.locator(":scope > g").getAttribute("transform");
  expect(after).not.toBe(before);
  const history = page.getByRole("group", {
    name: "页面撤销重做",
    exact: true,
  });
  await history.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(bubble.locator(":scope > g")).toHaveAttribute(
    "transform",
    before!,
  );
  await expect(bubble).toContainText("同步修改");
  await history.getByRole("button", { name: "重做", exact: true }).click();
  await expect(bubble.locator(":scope > g")).toHaveAttribute(
    "transform",
    after!,
  );
  const svgPending = page.waitForEvent("download");
  await section.getByRole("button", { name: "SVG", exact: true }).click();
  const svgDownload = await svgPending,
    svg = (await readFile((await svgDownload.path())!)).toString();
  expect(svg).toContain('width="640" height="480"');
  expect(svg).toContain("同步修改");
  expect(svg).not.toContain('role="button"');
  expect(svg).not.toContain("#7186bd");
  const pngPending = page.waitForEvent("download");
  await section.getByRole("button", { name: "PNG", exact: true }).click();
  const pngDownload = await pngPending,
    pngBytes = await readFile((await pngDownload.path())!),
    png = UPNG.decode(
      pngBytes.buffer.slice(
        pngBytes.byteOffset,
        pngBytes.byteOffset + pngBytes.byteLength,
      ),
    );
  expect([png.width, png.height]).toEqual([640, 480]);
  const pixels = new Uint8Array(UPNG.toRGBA8(png)[0]);
  expect([...pixels.slice(0, 4)]).toEqual([66, 136, 204, 255]);
  await setSlider(page, "底图缩放", 50);
  const underlay = page.locator(".bubble-page-canvas > image");
  await expect(underlay).toHaveAttribute("width", "320");
  await expect(underlay).toHaveAttribute("x", "160");
  await page.getByLabel("拖动底图", { exact: true }).check();
  await page.locator(".bubble-page-canvas").scrollIntoViewIfNeeded();
  const start = await page
    .locator(".bubble-page-canvas")
    .evaluate((element) => {
      const point = new DOMPoint(200, 150).matrixTransform(
        (element as SVGSVGElement).getScreenCTM()!,
      );
      return { x: point.x, y: point.y };
    });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 30, start.y + 20, { steps: 3 });
  await page.mouse.up();
  expect(Number(await underlay.getAttribute("x"))).toBeGreaterThan(170);
  await history.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(underlay).toHaveAttribute("x", "160");
  await setSlider(page, "底图透明度", 50);
  const fadedPending = page.waitForEvent("download");
  await section.getByRole("button", { name: "PNG", exact: true }).click();
  const fadedDownload = await fadedPending,
    faded = UPNG.decode(
      new Uint8Array(await readFile((await fadedDownload.path())!)).buffer,
    ),
    fadedPixels = new Uint8Array(UPNG.toRGBA8(faded)[0]);
  expect([faded.width, faded.height]).toEqual([640, 480]);
  expect([...fadedPixels.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  const at = (135 * faded.width + 175) * 4;
  expect(fadedPixels[at]).toBeGreaterThanOrEqual(159);
  expect(fadedPixels[at]).toBeLessThanOrEqual(162);
  expect(fadedPixels[at + 2]).toBeGreaterThanOrEqual(228);
  expect(fadedPixels[at + 2]).toBeLessThanOrEqual(231);
  await page.getByLabel("拖动底图", { exact: true }).uncheck();
  await page
    .getByLabel("台本（每行一句）", { exact: true })
    .fill("（心声）\n【旁白】\n说话！！\n最后一句");
  await page.getByRole("button", { name: "台本排入页面", exact: true }).click();
  const bubbles = section.locator('g[role="button"]');
  await expect(bubbles).toHaveCount(4);
  const x = await bubbles.evaluateAll((items) =>
    items.map((item) =>
      Number(
        item
          .firstElementChild!.getAttribute("transform")!
          .match(/translate\(([^ ]+)/)![1],
      ),
    ),
  );
  expect(x[0]).toBeGreaterThan(x[1]);
  expect(x[1]).toBeGreaterThan(x[2]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "收起页面，返回单气泡", exact: true })
    .click();
  await page.getByLabel("对白", { exact: true }).scrollIntoViewIfNeeded();
  const preview = (await page.locator(".bubble-live-preview").boundingBox())!;
  expect(preview.y).toBeGreaterThanOrEqual(0);
  expect(preview.y).toBeLessThan(3);
  await expect(page.locator(".bubble-editor-stage")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("bubble contour handles add, drag and delete with single-gesture history, keyboard movement and persistent projects", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("画布编辑模式").selectOption("轮廓");
  const nodes = page.locator(".bubble-node"),
    first = nodes.first();
  const before = Number(await first.getAttribute("cx"));
  await first.scrollIntoViewIfNeeded();
  const bounds = (await first.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 25,
    bounds.y + bounds.height / 2,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => Number(await first.getAttribute("cx")))
    .toBeGreaterThan(before + 10);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  expect(Number(await first.getAttribute("cx"))).toBeCloseTo(before, 2);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await first.focus();
  const moved = Number(await first.getAttribute("cx"));
  await page.keyboard.press("Shift+ArrowRight");
  expect(Number(await first.getAttribute("cx"))).toBeCloseTo(moved + 10, 1);
  const count = await nodes.count();
  await page.locator(".bubble-editor").scrollIntoViewIfNeeded();
  const target = await page.locator(".bubble-editor").evaluate((svg) => {
    const root = svg as SVGSVGElement,
      first = root.querySelector(".bubble-node")!,
      fourth = root.querySelectorAll(".bubble-node")[3];
    const x =
        350 +
        (Number(first.getAttribute("cx")) - 350) * 1.3 * Math.cos(Math.PI / 12),
      y =
        245 +
        (Number(fourth.getAttribute("cy")) - 245) *
          1.3 *
          Math.sin(Math.PI / 12),
      p = new DOMPoint(x, y).matrixTransform(root.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.dblclick(target.x, target.y);
  await expect(nodes).toHaveCount(count + 1);
  await nodes.nth(1).click({ button: "right" });
  await expect(nodes).toHaveCount(count);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(nodes).toHaveCount(count + 1);
  await page.locator("body").click({ position: { x: 3, y: 3 } });
  await page.keyboard.press("h");
  await expect(nodes).toHaveCount(0);
  await page.keyboard.press("h");
  await expect(nodes).toHaveCount(count + 1);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "保存项目", exact: true }).click();
  const download = await pending,
    bytes = await readFile((await download.path())!),
    project = JSON.parse(bytes.toString());
  expect(project.data.nodes).toHaveLength(count + 1);
  await page.reload();
  await expect(nodes).toHaveCount(count + 1);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "bubble.json",
    mimeType: "application/json",
    buffer: bytes,
  });
  await expect(page.getByText("项目已加载。", { exact: true })).toBeVisible();
});

test("bubble exports union transparent tails, use portable Chinese font paths and align all eight ZIP variants", async ({
  page,
}) => {
  await page.goto("/tools/fukidashi");
  await expect(
    page.getByText("已载入本地思源黑体，SVG 字形可转路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("对白", { exact: true }).fill("你好，世界！12！？");
  await expect(
    page.locator('.bubble-editor [data-bubble-text="path"]'),
  ).not.toHaveCount(0);
  const root = page.getByRole("button", { name: "尾巴 1 根部", exact: true });
  const position = await root.evaluate((element) => ({
    x:
      Number(element.getAttribute("x")) +
      Number(element.getAttribute("width")) / 2,
    y:
      Number(element.getAttribute("y")) +
      Number(element.getAttribute("height")) / 2,
  }));
  await page.getByLabel("组合导出倍率").selectOption("1");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "8 种组合 ZIP", exact: true }).click();
  const download = await pending,
    files = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  expect(Object.keys(files)).toHaveLength(8);
  const frames = new Set<string>();
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith(".svg")) {
      const source = strFromU8(bytes);
      frames.add(source.match(/viewBox="([^"]+)"/)![1]);
      expect(source).not.toContain("<text");
      if (name.includes("含文字"))
        expect(source).toContain('data-bubble-text="path"');
      else expect(source).not.toContain('data-bubble-text="path"');
    }
  }
  expect(frames.size).toBe(1);
  const [left, top, width, height] = [...frames][0].split(" ").map(Number);
  const dimensions = new Set<string>();
  for (const [name, bytes] of Object.entries(files))
    if (name.endsWith(".png")) {
      const png = UPNG.decode(bytes.slice().buffer);
      dimensions.add(`${png.width}x${png.height}`);
      expect(png.width).toBe(Math.ceil(width));
      expect(png.height).toBe(Math.ceil(height));
    }
  expect(dimensions.size).toBe(1);
  const outline = UPNG.decode(files["轮廓-无文字.png"].slice().buffer),
    rgba = new Uint8Array(UPNG.toRGBA8(outline)[0]),
    x = Math.round(((position.x - left) / width) * outline.width),
    y = Math.round(((position.y - top) / height) * outline.height);
  expect(rgba[(y * outline.width + x) * 4 + 3]).toBe(0);
  for (let i = 0; i < 7; i++) {
    await page.getByRole("button", { name: "添加尾巴", exact: false }).click();
    await page
      .getByLabel("尾巴类型", { exact: true })
      .selectOption(
        ["Curved", "Triangle", "Thought", "Lightning", "Line"][i % 5],
      );
  }
  await expect(
    page.getByRole("button", { name: "添加尾巴", exact: false }),
  ).toBeDisabled();
  await expect(page.locator(".bubble-tail-handle")).toHaveCount(16);
  await page
    .getByLabel("对白", { exact: true })
    .fill("第一句\n\n第二句\n\n第三句\n\n第四句");
  await page.getByLabel("连结气泡", { exact: true }).check();
  const preview = page.getByRole("img", { name: "对白气泡预览", exact: true });
  await expect(preview).toContainText("第一句");
  await expect(preview).toContainText("第四句");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
