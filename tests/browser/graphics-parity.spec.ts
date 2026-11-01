import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import * as UPNG from "upng-js";
import { effectMarkup, svgDocument } from "../../src/lib/graphics";
import {
  defaultEffectLayer,
  initialEffectSettings,
} from "../../src/lib/effect-project";
import { toneTile } from "../../src/lib/effect-patterns";

async function bytes(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}

test("panel bleed reaches the page edge, high mutation changes topology and format changes retain the base", async ({
  page,
}) => {
  await page.goto("/tools/komawari");
  await page.getByLabel("画格数量", { exact: true }).press("Home");
  await page.getByLabel("出血概率", { exact: true }).press("End");
  const svg = (await bytes(page, "SVG")).toString();
  expect(svg).toContain('points="0,0 565,0 565,800 0,800"');
  expect(svg).not.toContain("<text");
  const image = UPNG.decode(Uint8Array.from(await bytes(page, "PNG")).buffer);
  expect(image.height).toBe(2400);
  await page
    .getByRole("button", { name: "以此方案继续变异", exact: true })
    .click();
  await page.getByLabel("变异强度", { exact: true }).press("End");
  const counts = await page
    .locator(".layout-card")
    .evaluateAll((cards) =>
      cards.map((card) => card.querySelectorAll("polygon").length),
    );
  expect(counts[0]).toBe(1);
  expect(counts.some((count) => count > 1)).toBe(true);
  await page.getByLabel("页面比例", { exact: true }).selectOption("Square");
  await expect(
    page.getByText("正在变异选中方案", { exact: true }),
  ).toBeVisible();
  const square = (await bytes(page, "SVG")).toString();
  expect(square).toContain('viewBox="0 0 800 800"');
  expect(square).toContain('points="0,0 800,0 800,800 0,800"');
});

test("effects exclude reference images, export true half scale, and preserve layer order, variants and projects", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  await page.getByLabel("画布", { exact: true }).selectOption("Custom");
  await page.getByLabel("画布宽度", { exact: true }).fill("320");
  await page.getByLabel("画布高度", { exact: true }).fill("160");
  await page.getByLabel("焦点 X（可在画布外）", { exact: true }).fill("-80");
  const image = new Uint8Array(16).fill(255);
  for (let i = 0; i < 16; i += 4) image[i + 1] = image[i + 2] = 0;
  await page.getByLabel("载入参考图").setInputFiles({
    name: "reference.png",
    mimeType: "image/png",
    buffer: Buffer.from(UPNG.encode([image.buffer], 2, 2, 0)),
  });
  await expect(page.getByAltText("仅预览的参考图")).toBeVisible();
  await page.getByRole("button", { name: "隐藏图层 1", exact: true }).click();
  await page.getByLabel("位图倍率（PNG／JPEG）").selectOption("0.5");
  const transparent = UPNG.decode(
    Uint8Array.from(await bytes(page, "PNG")).buffer,
  );
  expect([transparent.width, transparent.height]).toEqual([160, 80]);
  expect(
    new Uint8Array(UPNG.toRGBA8(transparent)[0]).every((v) => v === 0),
  ).toBe(true);
  expect((await bytes(page, "SVG")).toString()).not.toContain("<image");
  await page.getByRole("button", { name: "显示图层 1", exact: true }).click();
  await page.getByLabel("效果类型", { exact: true }).selectOption("Checker");
  await page.getByLabel("图层颜色", { exact: true }).fill("#ff0000");
  await page.getByRole("button", { name: /添加图层/ }).click();
  await page.getByLabel("效果类型", { exact: true }).selectOption("Checker");
  await page.getByLabel("图层颜色", { exact: true }).fill("#0000ff");
  await page.getByLabel("不透明度", { exact: true }).press("End");
  await page.getByLabel("焦点 X（可在画布外）", { exact: true }).fill("100");
  await page.locator(".layer-row").last().getByRole("button").first().click();
  expect(
    await page.getByLabel("焦点 X（可在画布外）", { exact: true }).inputValue(),
  ).toBe("-80");
  await page.locator(".layer-row").first().getByRole("button").first().click();
  expect(
    await page.getByLabel("焦点 X（可在画布外）", { exact: true }).inputValue(),
  ).toBe("100");
  await page.getByLabel("位图倍率（PNG／JPEG）").selectOption("1");
  const pixel = async () => {
    const png = UPNG.decode(Uint8Array.from(await bytes(page, "PNG")).buffer);
    return [
      ...new Uint8Array(UPNG.toRGBA8(png)[0]).slice(
        (png.width * 5 + 5) * 4,
        (png.width * 5 + 5) * 4 + 4,
      ),
    ];
  };
  expect(await pixel()).toEqual([0, 0, 255, 255]);
  const fullSvg = (await bytes(page, "SVG")).toString();
  await page.getByLabel("精细绘制预览", { exact: true }).uncheck();
  await expect(page.locator(".svg-preview canvas")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".svg-preview canvas")
        .evaluate((node) => (node as HTMLCanvasElement).width),
    )
    .toBe(320);
  expect((await bytes(page, "SVG")).toString()).toBe(fullSvg);
  await page.getByLabel("精细绘制预览", { exact: true }).check();
  await page.getByRole("button", { name: "下移图层 2", exact: true }).click();
  expect(await pixel()).toEqual([255, 0, 0, 255]);
  await page.getByRole("button", { name: "复制当前图层", exact: true }).click();
  await expect(page.locator(".layer-row")).toHaveCount(3);
  await page.getByLabel("候选数量", { exact: true }).selectOption("4");
  await page.getByRole("button", { name: "生成候选变体", exact: true }).click();
  await expect(page.locator(".effect-candidate")).toHaveCount(4);
  await page
    .getByRole("button", { name: "采用效果变体 1", exact: true })
    .click();
  const project = JSON.parse((await bytes(page, "保存项目")).toString());
  expect(project.data.cx).toBe(100);
  expect(
    project.data.layers.some((l: { centerX: number }) => l.centerX === -80),
  ).toBe(true);
  expect(project.data.layers).toHaveLength(3);
  expect(JSON.stringify(project)).not.toContain("blob:");
  await page.evaluate(() =>
    Object.defineProperty(window, "open", {
      value: (url: string) => {
        Reflect.set(window, "sharedX", url);
        return null;
      },
    }),
  );
  await page.getByRole("button", { name: "分享到 X", exact: true }).click();
  const shared = await page.evaluate(() =>
    String(Reflect.get(window, "sharedX")),
  );
  expect(new URL(shared).origin).toBe("https://twitter.com");
  expect(new URL(shared).searchParams.get("url")).toContain("#project=");
  await page.reload();
  await expect(page.locator(".layer-row")).toHaveCount(3);
  expect(await page.getByLabel("画布宽度", { exact: true }).inputValue()).toBe(
    "320",
  );
  await expect(page.getByAltText("仅预览的参考图")).toHaveCount(0);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "project.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByText("项目已加载。", { exact: true })).toBeVisible();
});

test("black flashes cut a real transparent hole and Urchin rays form bounded double-tapered rings", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  const base = {
    ...defaultEffectLayer,
    radius: 20,
    quantity: 40,
    radiusJitter: 0,
    angleJitter: 0,
    weightJitter: 0,
    lengthJitter: 0,
    spikeLength: 8,
    innerLines: 0,
    outerSpikes: 0,
  };
  const fixtures = [
    { ...base, type: "Solid burst" },
    { ...base, type: "Solid burst", white: true },
    { ...base, type: "Solid burst", outerField: "circle", outerRadius: 50 },
    { ...base, type: "Urchin", lineLength: 0.3, rings: 1, weight: 6 },
  ].map((layer) =>
    svgDocument(effectMarkup(layer, 64, 64, 128, 128), 128, 128),
  );
  const pixels = await page.evaluate(async (sources) => {
    const result = [];
    for (const source of sources) {
      const url = URL.createObjectURL(
        new Blob([source], { type: "image/svg+xml" }),
      );
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = reject;
          image.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        result.push(
          [
            [64, 64],
            [0, 0],
            [104, 64],
            [94, 64],
            [127, 64],
          ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]),
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return result;
  }, fixtures);
  expect(pixels[0][0][3]).toBe(0);
  expect(pixels[0][1][3]).toBe(255);
  expect(pixels[1][0]).toEqual([255, 255, 255, 255]);
  expect(pixels[2][0][3]).toBe(0);
  expect(pixels[2][1][3]).toBe(0);
  expect(pixels[2][2][3]).toBe(255);
  expect(pixels[3][0][3]).toBe(0);
  expect(pixels[3][3][3]).toBe(255);
  expect(pixels[3][4][3]).toBe(0);
});

test("Euclidean tones retain continuous black coverage through inversion and woven curves remain transparent", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  const densities = [0, 0.15, 0.49, 0.5, 0.51, 0.85, 1];
  const fixtures = densities.map((density) =>
    svgDocument(toneTile(128, density), 128, 128),
  );
  fixtures.push(
    svgDocument(
      effectMarkup(
        {
          ...defaultEffectLayer,
          type: "Woven",
          color: "#000000",
          count: 40,
          curve: true,
          angle: 45,
          passes: 4,
        },
        64,
        64,
        128,
        128,
      ),
      128,
      128,
    ),
  );
  const results = await page.evaluate(async (sources) => {
    const output = [];
    for (const source of sources) {
      const url = URL.createObjectURL(
        new Blob([source], { type: "image/svg+xml" }),
      );
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = reject;
          image.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, 128, 128).data;
        let alpha = 0,
          colored = 0,
          clear = 0;
        for (let i = 0; i < data.length; i += 4) {
          alpha += data[i + 3] / 255;
          if (data[i + 3] && (data[i] || data[i + 1] || data[i + 2])) colored++;
          if (data[i + 3] === 0) clear++;
        }
        output.push({ coverage: alpha / (128 * 128), colored, clear });
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return output;
  }, fixtures);
  densities.forEach((density, index) => {
    expect(Math.abs(results[index].coverage - density)).toBeLessThan(0.012);
    expect(results[index].colored).toBe(0);
  });
  expect(results[4].coverage - results[2].coverage).toBeGreaterThan(0);
  const woven = results.at(-1)!;
  expect(woven.colored).toBe(0);
  expect(woven.clear).toBeGreaterThan(128 * 128 * 0.1);
  expect(woven.coverage).toBeGreaterThan(0.01);
});

test("tone gradient direction is independent from dot angle and waving parallel lines retain their coverage", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  const layer = {
    ...defaultEffectLayer,
    color: "#000000",
    spacing: 8,
    type: "Gradient",
    startDensity: 1,
    endDensity: 0,
  };
  const fixtures = [
    { ...layer, gradientDirection: 0, angle: 45 },
    { ...layer, gradientDirection: 90, angle: 45 },
    {
      ...layer,
      gradientDirection: 27,
      angle: 63,
      startDensity: 1,
      endDensity: 1,
    },
    { ...layer, type: "Line tone", density: 0.5 },
    { ...layer, type: "Line tone", density: 0.5, lineWave: 0.9 },
    { ...layer, type: "Halftone", density: 0.5 },
    { ...layer, type: "Halftone", density: 0.5, toneJitter: 1 },
  ].map((value) =>
    svgDocument(effectMarkup(value, 64, 64, 128, 128), 128, 128),
  );
  const samples = await page.evaluate(async (sources) => {
    const result = [],
      alphas: Uint8Array[] = [];
    for (const source of sources) {
      const url = URL.createObjectURL(
        new Blob([source], { type: "image/svg+xml" }),
      );
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = reject;
          image.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const rgba = ctx.getImageData(0, 0, 128, 128).data,
          alpha = new Uint8Array(128 * 128);
        let total = 0,
          left = 0,
          right = 0,
          top = 0,
          bottom = 0;
        for (let y = 0; y < 128; y++)
          for (let x = 0; x < 128; x++) {
            const value = rgba[(y * 128 + x) * 4 + 3] / 255;
            alpha[y * 128 + x] = rgba[(y * 128 + x) * 4 + 3];
            total += value;
            if (x < 32) left += value;
            if (x >= 96) right += value;
            if (y < 32) top += value;
            if (y >= 96) bottom += value;
          }
        alphas.push(alpha);
        result.push({
          total: total / 16384,
          left: left / 4096,
          right: right / 4096,
          top: top / 4096,
          bottom: bottom / 4096,
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return {
      result,
      jittered: alphas[5].filter((value, i) => value !== alphas[6][i]).length,
    };
  }, fixtures);
  expect(samples.result[0].left - samples.result[0].right).toBeGreaterThan(0.6);
  expect(
    Math.abs(samples.result[0].top - samples.result[0].bottom),
  ).toBeLessThan(0.04);
  expect(samples.result[1].top - samples.result[1].bottom).toBeGreaterThan(0.6);
  expect(samples.result[2].total).toBeGreaterThan(0.995);
  expect(Math.abs(samples.result[3].total - 0.5)).toBeLessThan(0.01);
  expect(Math.abs(samples.result[4].total - 0.5)).toBeLessThan(0.02);
  expect(samples.jittered).toBeGreaterThan(100);
});

test("grain density controls actual area at different canvas sizes and hatch edges keep reversible transparent boundaries", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  const grain = {
    ...defaultEffectLayer,
    type: "Grain",
    color: "#000000",
    size: 2,
    grainRoughness: 0.8,
  };
  const edge = {
    ...defaultEffectLayer,
    type: "Hatch edge",
    color: "#000000",
    coverage: 0,
    edgeShape: "circle",
    aspect: 2,
    radius: 25,
  };
  const fixtures = [
    ...[0, 0.25, 0.75, 1].map((density) => ({
      layer: { ...grain, density },
      width: 128,
      height: 128,
    })),
    { layer: { ...grain, density: 0.75 }, width: 256, height: 128 },
    { layer: edge, width: 160, height: 120 },
    { layer: { ...edge, edgeSide: "outside" }, width: 160, height: 120 },
    {
      layer: {
        ...edge,
        edgeShape: "line",
        solidWidth: 40,
        gradientDirection: 0,
      },
      width: 160,
      height: 120,
    },
    {
      layer: {
        ...edge,
        edgeShape: "line",
        solidWidth: 40,
        gradientDirection: 0,
        edgeSide: "outside",
      },
      width: 160,
      height: 120,
    },
    {
      layer: {
        ...defaultEffectLayer,
        type: "Woven",
        count: 20,
        curve: true,
        flowField: "ring",
        innerGap: 25,
        weight: 1,
      },
      width: 160,
      height: 120,
    },
  ].map(({ layer, width, height }) => ({
    svg: svgDocument(
      effectMarkup(layer, width / 2, height / 2, width, height),
      width,
      height,
    ),
    width,
    height,
  }));
  const images = await page.evaluate(async (fixtures) => {
    const result = [];
    for (const { svg, width, height } of fixtures) {
      const url = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml" }),
      );
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = reject;
          image.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const rgba = ctx.getImageData(0, 0, width, height).data;
        let total = 0,
          nonBlack = 0;
        for (let i = 0; i < rgba.length; i += 4) {
          total += rgba[i + 3] / 255;
          if (rgba[i + 3] && (rgba[i] || rgba[i + 1] || rgba[i + 2]))
            nonBlack++;
        }
        result.push({
          total: total / (width * height),
          center: rgba[((height / 2) * width + width / 2) * 4 + 3],
          left: rgba[((height / 2) * width + 10) * 4 + 3],
          right: rgba[((height / 2) * width + width - 10) * 4 + 3],
          nonBlack,
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return result;
  }, fixtures);
  expect(images[0].total).toBe(0);
  expect(Math.abs(images[1].total - 0.25)).toBeLessThan(0.05);
  expect(Math.abs(images[2].total - 0.75)).toBeLessThan(0.05);
  expect(images[3].total).toBe(1);
  expect(Math.abs(images[4].total - images[2].total)).toBeLessThan(0.01);
  expect(images.slice(0, 9).every((image) => image.nonBlack === 0)).toBe(true);
  expect(images[5].center).toBe(255);
  expect(images[5].left).toBe(0);
  expect(images[6].center).toBe(0);
  expect(images[6].left).toBe(255);
  expect(images[7].left).toBe(255);
  expect(images[7].right).toBe(0);
  expect(images[8].left).toBe(0);
  expect(images[8].right).toBe(255);
  expect(images[9].center).toBe(0);
  expect(images[9].total).toBeGreaterThan(0.01);
  expect(images[9].total).toBeLessThan(0.8);
});

test("woven structure controls persist and regenerate-all only replaces every layer seed", async ({
  page,
}) => {
  await page.addInitScript(
    (settings) => localStorage.setItem("oy-effects", JSON.stringify(settings)),
    {
      ...initialEffectSettings,
      layers: [
        {
          ...defaultEffectLayer,
          id: "woven-controls",
          type: "Woven",
          count: 20,
        },
        { ...defaultEffectLayer, id: "second-controls", visible: false },
      ],
    },
  );
  await page.goto("/tools/koukasen");
  await page.getByLabel("按密度自动估算线束尺寸").uncheck();
  await page.getByLabel("编织流场", { exact: true }).selectOption("ring");
  await page.getByLabel("每束线条数", { exact: true }).press("Home");
  await page.getByLabel("每束线条数", { exact: true }).press("ArrowRight");
  await page.getByLabel("曲线编织", { exact: true }).check();
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("oy-effects")!));
  await expect.poll(async () => (await saved()).layers[0].lineCount).toBe(2);
  const before = await saved();
  expect(before.layers[0].flowField).toBe("ring");
  expect(before.layers[0].curve).toBe(true);
  expect(before.layers[0].bundleSize).toBeGreaterThanOrEqual(16);
  await page.getByRole("button", { name: "重抽全部图层", exact: true }).click();
  await expect
    .poll(async () =>
      (await saved()).layers.every(
        (layer: { seed: string }, i: number) =>
          layer.seed !== before.layers[i].seed,
      ),
    )
    .toBe(true);
  const after = await saved();
  expect(
    after.layers.map((layer: { seed: string }) => ({ ...layer, seed: "" })),
  ).toEqual(
    before.layers.map((layer: { seed: string }) => ({ ...layer, seed: "" })),
  );
});
