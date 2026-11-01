import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { readPsd, initializeCanvas } from "ag-psd";
import UPNG from "upng-js";

async function downloaded(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return new Uint8Array(await readFile((await file.path())!));
}
async function slider(page: Page, name: string, value: number) {
  await page.getByLabel(name, { exact: true }).evaluate((input, value) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}
function positions(svg: string) {
  return [
    ...svg.matchAll(
      /data-letter-index="(\d+)" data-letter-form="[^"]+" transform="translate\(([^ ]+) ([^)]+)\)/g,
    ),
  ].map((match) => ({
    index: Number(match[1]),
    x: Number(match[2]),
    y: Number(match[3]),
  }));
}

test("gray stays opaque and hollow lettering cuts all overlapping faces from PNG, ZIP and decoded PSD layers", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("|");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "旋转", 0);
  await slider(page, "字号", 180);
  await slider(page, "描边宽度", 0);
  const color = async (name: string, value: string) => {
    await page.getByLabel(name, { exact: true }).evaluate((input, value) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  };
  const rgba = (bytes: Uint8Array) =>
    new Uint8Array(UPNG.toRGBA8(UPNG.decode(bytes.slice().buffer))[0]);
  await color("填充", "#111111");
  await page.getByLabel("字面填充", { exact: true }).selectOption("gray");
  for (const shade of [45, 5, 95]) {
    await slider(page, "灰色墨量", shade);
    const pixels = rgba(await downloaded(page, "PNG"));
    const channel = Math.round(255 * (1 - shade / 100) + (17 * shade) / 100);
    let ink = 0,
      wrong = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3] === 255) {
        ink++;
        if ([0, 1, 2].some((c) => pixels[i + c] !== channel)) wrong++;
      }
    expect(ink).toBeGreaterThan(1000);
    expect(wrong).toBe(0);
  }
  const project = await downloaded(page, "保存项目");
  const invalid = JSON.parse(strFromU8(project));
  invalid.data.grayShade = 96;
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "invalid-gray.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(invalid)),
  });
  await expect(page.getByLabel("灰色墨量", { exact: true })).toHaveValue("95");
  await page.reload();
  await expect(page.getByLabel("字面填充", { exact: true })).toHaveValue(
    "gray",
  );
  await expect(page.getByLabel("灰色墨量", { exact: true })).toHaveValue("95");
  await color("填充", "#0000ff");
  await page.getByLabel("字面填充", { exact: true }).selectOption("solid");
  const solid = rgba(await downloaded(page, "PNG"));
  await page.getByLabel("字面填充", { exact: true }).selectOption("lineOnly");
  const hollow = rgba(await downloaded(page, "PNG"));
  let inside = 0,
    erased = 0,
    outside = 0;
  for (let i = 0; i < solid.length; i += 4) {
    if (solid[i + 3] === 255) {
      inside++;
      if (hollow[i + 3] === 0) erased++;
    }
    if (
      solid[i + 3] === 0 &&
      hollow[i + 3] === 255 &&
      hollow[i] === 0 &&
      hollow[i + 1] === 0 &&
      hollow[i + 2] === 255
    )
      outside++;
  }
  expect(erased / inside).toBeGreaterThan(0.995);
  expect(outside).toBeGreaterThan(500);
  const y = 500;
  const bands: { start: number; end: number }[] = [];
  for (let x = 0; x < 1800; x++) {
    if (hollow[(y * 1800 + x) * 4 + 3] <= 3) continue;
    if (!bands.length || bands.at(-1)!.end !== x - 1)
      bands.push({ start: x, end: x });
    else bands.at(-1)!.end = x;
  }
  expect(bands).toHaveLength(2);
  expect(bands[1].start - bands[0].end).toBeGreaterThan(10);
  await slider(page, "描边宽度", 12);
  const bordered = rgba(await downloaded(page, "PNG"));
  let white = 0,
    blue = 0;
  for (let i = 0; i < bordered.length; i += 4)
    if (bordered[i + 3] === 255) {
      if (
        bordered[i] === 255 &&
        bordered[i + 1] === 255 &&
        bordered[i + 2] === 255
      )
        white++;
      if (bordered[i] === 0 && bordered[i + 1] === 0 && bordered[i + 2] === 255)
        blue++;
    }
  expect(white).toBeGreaterThan(1000);
  expect(blue).toBeGreaterThan(500);
  await page.getByLabel("拟声文字", { exact: true }).fill("HH");
  await slider(page, "字号", 80);
  await slider(page, "字间距", -30);
  await page.getByLabel("字面填充", { exact: true }).selectOption("solid");
  await slider(page, "描边宽度", 0);
  const faces = rgba(await downloaded(page, "PNG"));
  await page.getByLabel("字面填充", { exact: true }).selectOption("lineOnly");
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  const names = Object.keys(zip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(names).toHaveLength(2);
  for (const name of names) {
    const pixels = rgba(zip[name.replace(/\.svg$/, ".png")]);
    let facePixels = 0,
      removed = 0;
    for (let i = 0; i < faces.length; i += 4)
      if (faces[i + 3] === 255) {
        facePixels++;
        if (pixels[i + 3] === 0) removed++;
      }
    expect(removed / facePixels).toBeGreaterThan(0.99);
  }
  await page.getByLabel("启用投影或立体侧面", { exact: true }).check();
  await slider(page, "投影方向", 0);
  await slider(page, "投影长度", 20);
  await color("投影字面颜色", "#0000ff");
  const shadowZip = unzipSync(await downloaded(page, "图层 ZIP"));
  const layers = Object.keys(shadowZip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(layers).toHaveLength(3);
  const svg = strFromU8(shadowZip["合成.svg"]);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g))
    expect(ids).toContain(id);
  const shadowPixels = rgba(shadowZip[layers[0].replace(/\.svg$/, ".png")]);
  const sourcePixels = rgba(zip["合成.png"]);
  let shiftedDifferent = 0;
  for (let y = 0; y < 1000; y++)
    for (let x = 40; x < 1800; x++) {
      const target = (y * 1800 + x) * 4,
        source = target - 160;
      if (Math.abs(shadowPixels[target + 3] - sourcePixels[source + 3]) > 3)
        shiftedDifferent++;
    }
  expect(shiftedDifferent).toBeLessThan(20);
  const reference = rgba(shadowZip["合成.png"]);
  const compose = async (images: { data: string; x: number; y: number }[]) => {
    const encoded = await page.evaluate(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const source of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${source.data}`;
        await image.decode();
        ctx.drawImage(image, source.x, source.y);
      }
      return canvas.toDataURL().split(",")[1];
    }, images);
    return rgba(new Uint8Array(Buffer.from(encoded, "base64")));
  };
  const compare = (image: Uint8Array) => {
    let different = 0;
    for (let i = 0; i < image.length; i += 4)
      if (
        Math.abs(image[i + 3] - reference[i + 3]) > 3 ||
        (reference[i + 3] > 0 &&
          [0, 1, 2].some((c) => Math.abs(image[i + c] - reference[i + c]) > 3))
      )
        different++;
    expect(different).toBeLessThan(1800 * 1000 * 0.002);
  };
  compare(
    await compose(
      layers.map((name) => ({
        data: Buffer.from(shadowZip[name.replace(/\.svg$/, ".png")]).toString(
          "base64",
        ),
        x: 0,
        y: 0,
      })),
    ),
  );
  initializeCanvas(
    () => {
      throw new Error("PSD must decode layer pixels");
    },
    (width, height) =>
      ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
        colorSpace: "srgb",
      }) as ImageData,
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    useImageData: true,
    skipCompositeImageData: true,
  });
  expect(psd.children).toHaveLength(3);
  compare(
    await compose(
      psd.children!.map((layer) => ({
        data: Buffer.from(
          UPNG.encode(
            [layer.imageData!.data.slice().buffer],
            layer.imageData!.width,
            layer.imageData!.height,
            0,
          ),
        ).toString("base64"),
        x: layer.left ?? 0,
        y: layer.top ?? 0,
      })),
    ),
  );
  await page.getByLabel("投影模式", { exact: true }).selectOption("extrude");
  await expect(
    page
      .getByRole("img", { name: "拟声字预览" })
      .locator("[data-letter-shadow] use"),
  ).toHaveCount(40);
  const hollowProject = await downloaded(page, "保存项目");
  const savedSvg = strFromU8(await downloaded(page, "SVG"));
  await page.getByLabel("字面填充", { exact: true }).selectOption("white");
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "hollow.json",
    mimeType: "application/json",
    buffer: Buffer.from(hollowProject),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.reload();
  await expect(page.getByLabel("字面填充", { exact: true })).toHaveValue(
    "lineOnly",
  );
});

test("lettering static shake exports symmetric hollow ink contours, canvas-relative directions and independent fading layers", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("|");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "旋转", 0);
  await slider(page, "字号", 180);
  await slider(page, "描边宽度", 0);
  await page.getByLabel("填充", { exact: true }).evaluate((input) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "#0000ff");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByLabel("启用静态抖动", { exact: true }).check();
  await slider(page, "抖动组数", 1);
  await slider(page, "抖动幅度", 15);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("[data-letter-shake] use")).toHaveCount(2);
  const files = unzipSync(await downloaded(page, "图层 ZIP"));
  const names = Object.keys(files)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(names[0]).toContain("抖动轮廓");
  const outline = strFromU8(files[names[0]]);
  expect(outline).toContain('fill="none"');
  expect(outline).toContain('stroke="#0000ff"');
  expect(outline).not.toContain("data-letter-index");
  expect(strFromU8(files[names[1]])).not.toContain("data-letter-shake");
  const rgba = (bytes: Uint8Array) =>
    new Uint8Array(UPNG.toRGBA8(UPNG.decode(bytes.slice().buffer))[0]);
  const pixels = rgba(files[names[0].replace(/\.svg$/, ".png")]);
  let minY = 1000,
    maxY = -1;
  for (let pixel = 0; pixel < pixels.length / 4; pixel++)
    if (pixels[pixel * 4 + 3] > 3) {
      minY = Math.min(minY, Math.floor(pixel / 1800));
      maxY = Math.max(maxY, Math.floor(pixel / 1800));
    }
  const y = Math.floor((minY + maxY) / 2);
  const bars: { start: number; end: number; alpha: number }[] = [];
  for (let x = 0; x < 1800; x++) {
    const alpha = pixels[(y * 1800 + x) * 4 + 3];
    if (alpha <= 3) continue;
    if (!bars.length || bars.at(-1)!.end !== x - 1)
      bars.push({ start: x, end: x, alpha });
    else {
      bars.at(-1)!.end = x;
      bars.at(-1)!.alpha = Math.max(bars.at(-1)!.alpha, alpha);
    }
  }
  expect(bars).toHaveLength(4);
  for (const bar of bars)
    expect(Math.abs(bar.alpha - 166)).toBeLessThanOrEqual(1);
  for (const [left, right] of [
    [bars[0], bars[1]],
    [bars[2], bars[3]],
  ]) {
    expect(right.start - left.end).toBeGreaterThan(5);
    const center = Math.floor((left.start + right.end) / 2);
    expect(pixels[(y * 1800 + center) * 4 + 3]).toBe(0);
  }
  expect(bars[2].start - bars[0].start).toBe(60);
  await slider(page, "抖动组数", 4);
  await slider(page, "抖动方向", 90);
  await slider(page, "旋转", 20);
  await expect(preview.locator("[data-letter-shake] use")).toHaveCount(8);
  const transforms = await preview
    .locator("[data-letter-shake] use")
    .evaluateAll((elements) =>
      elements.map((e) => ({
        transform: e.getAttribute("transform")!,
        opacity: e.getAttribute("opacity")!,
      })),
    );
  for (const [index, source] of transforms.entries()) {
    const vector = source.transform.match(/translate\(([^ ]+) ([^)]+)\)/)!;
    expect(Math.abs(Number(vector[1]))).toBeLessThan(1e-8);
    expect(Number(vector[2])).toBe(
      (index % 2 ? 1 : -1) * 15 * (Math.floor(index / 2) + 1),
    );
    expect(Number(source.opacity)).toBe(
      [0.65, 0.45, 0.25, 0.25][Math.floor(index / 2)],
    );
  }
  await page.getByLabel("启用文字残影", { exact: true }).check();
  await page.getByLabel("启用投影或立体侧面", { exact: true }).check();
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  const layerNames = Object.keys(zip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(layerNames.map((name) => name.split("-").slice(1).join("-"))).toEqual([
    "残影.svg",
    "抖动轮廓.svg",
    "投影.svg",
    "1-_.svg",
  ]);
  for (const name of [layerNames[0], ...layerNames.slice(2)])
    expect(strFromU8(zip[name])).not.toContain("data-letter-shake");
  const compose = async (images: { data: string; x: number; y: number }[]) => {
    const encoded = await page.evaluate(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const source of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${source.data}`;
        await image.decode();
        ctx.drawImage(image, source.x, source.y);
      }
      return canvas.toDataURL().split(",")[1];
    }, images);
    return rgba(new Uint8Array(Buffer.from(encoded, "base64")));
  };
  const reference = rgba(zip["合成.png"]);
  const compare = (image: Uint8Array) => {
    let different = 0;
    for (let i = 0; i < image.length; i += 4)
      if (
        Math.abs(image[i + 3] - reference[i + 3]) > 3 ||
        (reference[i + 3] > 0 &&
          [0, 1, 2].some((c) => Math.abs(image[i + c] - reference[i + c]) > 3))
      )
        different++;
    expect(different).toBeLessThan(1800 * 1000 * 0.002);
  };
  compare(
    await compose(
      layerNames.map((name) => ({
        data: Buffer.from(zip[name.replace(/\.svg$/, ".png")]).toString(
          "base64",
        ),
        x: 0,
        y: 0,
      })),
    ),
  );
  initializeCanvas(
    () => {
      throw new Error("PSD test must decode pixels without a canvas");
    },
    (width, height) =>
      ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
        colorSpace: "srgb",
      }) as ImageData,
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    useImageData: true,
    skipCompositeImageData: true,
  });
  expect(psd.children?.map((layer) => layer.name)).toEqual([
    "残影",
    "抖动轮廓",
    "投影",
    "1-|",
  ]);
  compare(
    await compose(
      psd.children!.map((layer) => ({
        data: Buffer.from(
          UPNG.encode(
            [layer.imageData!.data.slice().buffer],
            layer.imageData!.width,
            layer.imageData!.height,
            0,
          ),
        ).toString("base64"),
        x: layer.left ?? 0,
        y: layer.top ?? 0,
      })),
    ),
  );
  const project = await downloaded(page, "保存项目");
  expect(JSON.parse(strFromU8(project)).data.shake).toEqual({
    amplitude: 15,
    count: 4,
    angle: 90,
  });
  const savedSvg = strFromU8(await downloaded(page, "SVG"));
  await slider(page, "抖动幅度", 0);
  await expect(preview.locator("[data-letter-shake]")).toHaveCount(0);
  const zero = await downloaded(page, "PNG");
  const zeroZip = unzipSync(await downloaded(page, "图层 ZIP"));
  expect(
    Object.keys(zeroZip).filter(
      (name) => name.endsWith(".svg") && name !== "合成.svg",
    ),
  ).toHaveLength(3);
  await page.getByLabel("启用静态抖动", { exact: true }).uncheck();
  expect(
    Buffer.from(await downloaded(page, "PNG")).equals(Buffer.from(zero)),
  ).toBe(true);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "shake.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "invalid-shake.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tool: "sound-lettering",
        data: {
          ...JSON.parse(strFromU8(project)).data,
          shake: { amplitude: 99, count: 4, angle: 90 },
        },
      }),
    ),
  });
  await expect(
    page.getByText("此项目与当前工具不兼容。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
});

test("lettering negative surrounds expand actual ink behind overlapping white faces and preserve independent exported layers", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("HH");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "旋转", 0);
  await slider(page, "字号", 180);
  await slider(page, "字间距", -30);
  await page
    .getByRole("button", { name: "编辑第 2 个字", exact: true })
    .click();
  await slider(page, "水平偏移", -80);
  const color = async (name: string, value: string) =>
    page.getByLabel(name, { exact: true }).evaluate((input, value) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  await color("填充", "#000000");
  await color("描边", "#ff0000");
  await slider(page, "描边宽度", 0);
  await page.getByLabel("字面填充", { exact: true }).selectOption("white");
  const rgba = (bytes: Uint8Array) =>
    new Uint8Array(UPNG.toRGBA8(UPNG.decode(bytes.slice().buffer))[0]);
  const count = (pixels: Uint8Array, mode: "white" | "black" | "red") => {
    let result = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b, a] = pixels.subarray(i, i + 4);
      if (
        a > 245 &&
        (mode === "white"
          ? r > 245 && g > 245 && b > 245
          : mode === "black"
            ? r < 10 && g < 10 && b < 10
            : r > 245 && g < 10 && b < 10)
      )
        result++;
    }
    return result;
  };
  const baselineWhite = count(rgba(await downloaded(page, "PNG")), "white");
  await page.getByLabel("字面填充", { exact: true }).selectOption("negative");
  await slider(page, "描边宽度", 6);
  await slider(page, "反白底色扩张", 5);
  const narrow = rgba(await downloaded(page, "PNG"));
  await slider(page, "反白底色扩张", 20);
  const wide = rgba(await downloaded(page, "PNG"));
  expect(count(wide, "black")).toBeGreaterThan(count(narrow, "black") + 2000);
  expect(count(wide, "red")).toBeGreaterThan(500);
  expect(Math.abs(count(wide, "white") - baselineWhite)).toBeLessThan(150);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("[data-letter-negative]")).toHaveCount(1);
  await expect(
    preview.locator("[data-letter-negative] [data-letter-index]"),
  ).toHaveCount(0);
  await expect(preview.locator("[data-letter-index]")).toHaveCount(2);
  await page.getByLabel("启用文字残影", { exact: true }).check();
  await page.getByLabel("启用投影或立体侧面", { exact: true }).check();
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  const names = Object.keys(zip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(names.map((name) => name.split("-").slice(1).join("-"))).toEqual([
    "残影.svg",
    "投影.svg",
    "反白底色.svg",
    "1-H.svg",
    "2-H.svg",
  ]);
  for (const name of names.slice(3)) {
    expect(strFromU8(zip[name])).not.toContain("data-letter-negative");
    expect(strFromU8(zip[name])).not.toContain("data-letter-shadow");
  }
  const compose = async (images: { data: string; x: number; y: number }[]) => {
    const encoded = await page.evaluate(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const source of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${source.data}`;
        await image.decode();
        ctx.drawImage(image, source.x, source.y);
      }
      return canvas.toDataURL().split(",")[1];
    }, images);
    return rgba(new Uint8Array(Buffer.from(encoded, "base64")));
  };
  const reference = rgba(zip["合成.png"]);
  const compare = (pixels: Uint8Array) => {
    let difference = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (
        Math.abs(pixels[i + 3] - reference[i + 3]) > 3 ||
        (reference[i + 3] > 0 &&
          [0, 1, 2].some((c) => Math.abs(pixels[i + c] - reference[i + c]) > 3))
      )
        difference++;
    expect(difference).toBeLessThan(1800 * 1000 * 0.002);
  };
  compare(
    await compose(
      names.map((name) => ({
        data: Buffer.from(zip[name.replace(/\.svg$/, ".png")]).toString(
          "base64",
        ),
        x: 0,
        y: 0,
      })),
    ),
  );
  initializeCanvas(
    () => {
      throw new Error("PSD test must decode pixels without a canvas");
    },
    (width, height) =>
      ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
        colorSpace: "srgb",
      }) as ImageData,
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    useImageData: true,
    skipCompositeImageData: true,
  });
  expect(psd.children?.map((layer) => layer.name)).toEqual([
    "残影",
    "投影",
    "反白底色",
    "1-H",
    "2-H",
  ]);
  compare(
    await compose(
      psd.children!.map((layer) => ({
        data: Buffer.from(
          UPNG.encode(
            [layer.imageData!.data.slice().buffer],
            layer.imageData!.width,
            layer.imageData!.height,
            0,
          ),
        ).toString("base64"),
        x: layer.left ?? 0,
        y: layer.top ?? 0,
      })),
    ),
  );
  const project = await downloaded(page, "保存项目");
  expect(JSON.parse(strFromU8(project)).data.negativePadding).toBe(20);
  const savedSvg = strFromU8(await downloaded(page, "SVG"));
  await page.getByLabel("启用文字残影", { exact: true }).uncheck();
  await page.getByLabel("启用投影或立体侧面", { exact: true }).uncheck();
  await slider(page, "反白底色扩张", 0);
  await expect(preview.locator("[data-letter-negative]")).toHaveCount(0);
  const zero = await downloaded(page, "PNG");
  const zeroZip = unzipSync(await downloaded(page, "图层 ZIP"));
  expect(
    Object.keys(zeroZip).filter(
      (name) => name.endsWith(".svg") && name !== "合成.svg",
    ),
  ).toHaveLength(2);
  await page.getByLabel("字面填充", { exact: true }).selectOption("white");
  expect(
    Buffer.from(await downloaded(page, "PNG")).equals(Buffer.from(zero)),
  ).toBe(true);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "negative.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "bad-negative.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tool: "sound-lettering",
        data: { ...JSON.parse(strFromU8(project)).data, negativePadding: 1000 },
      }),
    ),
  });
  await expect(
    page.getByText("此项目与当前工具不兼容。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
});

test("lettering afterimages paint real fading fill-only glyphs, follow rotated baselines and export independent bottom layers", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("|");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "旋转", 0);
  await slider(page, "字号", 180);
  await slider(page, "描边宽度", 20);
  await page.getByRole("button", { name: "添加外描边", exact: true }).click();
  await page.getByLabel("字面填充", { exact: true }).selectOption("dots");
  await page.getByLabel("启用文字残影", { exact: true }).check();
  await slider(page, "残影数量", 4);
  await slider(page, "残影间距", 30);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("[data-letter-afterimage] use")).toHaveCount(4);
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  const names = Object.keys(zip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(names).toHaveLength(2);
  expect(names[0]).toContain("残影");
  const ghostSvg = strFromU8(zip[names[0]]);
  for (const excluded of [
    "data-letter-index",
    "data-letter-shadow",
    "data-letter-tone",
    "#ffffff",
    "<circle",
  ])
    expect(ghostSvg).not.toContain(excluded);
  expect(strFromU8(zip[names[1]])).not.toContain("data-letter-afterimage");
  const rgba = (bytes: Uint8Array) =>
    new Uint8Array(UPNG.toRGBA8(UPNG.decode(bytes.slice().buffer))[0]);
  const ghosts = rgba(zip[names[0].replace(/\.svg$/, ".png")]);
  const columns = new Uint8Array(1800);
  for (let pixel = 0; pixel < ghosts.length / 4; pixel++)
    columns[pixel % 1800] = Math.max(
      columns[pixel % 1800],
      ghosts[pixel * 4 + 3],
    );
  const bars: { start: number; end: number; alpha: number }[] = [];
  for (let x = 0; x < columns.length; x++) {
    if (columns[x] <= 1) continue;
    if (!bars.length || bars.at(-1)!.end !== x - 1)
      bars.push({ start: x, end: x, alpha: columns[x] });
    else {
      bars.at(-1)!.end = x;
      bars.at(-1)!.alpha = Math.max(bars.at(-1)!.alpha, columns[x]);
    }
  }
  expect(bars).toHaveLength(4);
  for (const [index, alpha] of [31, 48, 79, 128].entries()) {
    expect(Math.abs(bars[index].alpha - alpha)).toBeLessThanOrEqual(1);
    if (index) expect(bars[index].start - bars[index - 1].start).toBe(60);
  }
  let gray = 0;
  let nonGray = 0;
  for (let i = 0; i < ghosts.length; i += 4)
    if (ghosts[i + 3] > 20) {
      if (ghosts[i] !== ghosts[i + 1] || ghosts[i + 1] !== ghosts[i + 2])
        nonGray++;
      gray++;
    }
  expect(gray).toBeGreaterThan(5000);
  expect(nonGray).toBe(0);
  await page.getByLabel("启用投影或立体侧面", { exact: true }).check();
  await slider(page, "投影方向", 180);
  await slider(page, "投影长度", 15);
  const combinedZip = unzipSync(await downloaded(page, "图层 ZIP"));
  const combinedNames = Object.keys(combinedZip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(
    combinedNames.map((name) => name.split("-").slice(1).join("-")),
  ).toEqual(["残影.svg", "投影.svg", "1-_.svg"]);
  const full = strFromU8(combinedZip["合成.svg"]);
  expect(full.indexOf("data-letter-afterimage")).toBeLessThan(
    full.indexOf("data-letter-shadow"),
  );
  expect(strFromU8(combinedZip[combinedNames[1]])).not.toContain(
    "data-letter-afterimage",
  );
  const compose = async (images: { data: string; x: number; y: number }[]) => {
    const encoded = await page.evaluate(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const source of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${source.data}`;
        await image.decode();
        ctx.drawImage(image, source.x, source.y);
      }
      return canvas.toDataURL().split(",")[1];
    }, images);
    return rgba(new Uint8Array(Buffer.from(encoded, "base64")));
  };
  const reference = rgba(combinedZip["合成.png"]);
  const compare = (pixels: Uint8Array) => {
    let difference = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (
        Math.abs(pixels[i + 3] - reference[i + 3]) > 3 ||
        (reference[i + 3] > 0 &&
          [0, 1, 2].some((c) => Math.abs(pixels[i + c] - reference[i + c]) > 3))
      )
        difference++;
    expect(difference).toBeLessThan(1800 * 1000 * 0.002);
  };
  compare(
    await compose(
      combinedNames.map((name) => ({
        data: Buffer.from(combinedZip[name.replace(/\.svg$/, ".png")]).toString(
          "base64",
        ),
        x: 0,
        y: 0,
      })),
    ),
  );
  initializeCanvas(
    () => {
      throw new Error("PSD test must decode pixels without a canvas");
    },
    (width, height) =>
      ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
        colorSpace: "srgb",
      }) as ImageData,
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    useImageData: true,
    skipCompositeImageData: true,
  });
  expect(psd.children?.map((layer) => layer.name)).toEqual([
    "残影",
    "投影",
    "1-|",
  ]);
  compare(
    await compose(
      psd.children!.map((layer) => ({
        data: Buffer.from(
          UPNG.encode(
            [layer.imageData!.data.slice().buffer],
            layer.imageData!.width,
            layer.imageData!.height,
            0,
          ),
        ).toString("base64"),
        x: layer.left ?? 0,
        y: layer.top ?? 0,
      })),
    ),
  );
  await slider(page, "旋转", 20);
  await slider(page, "单字旋转", 70);
  const vector = (await preview
    .locator("[data-letter-afterimage] use")
    .first()
    .getAttribute("transform"))!.match(/translate\(([^ ]+) ([^)]+)\)/)!;
  expect(Math.abs(Number(vector[1]))).toBeLessThan(1e-8);
  expect(Number(vector[2])).toBe(-120);
  const savedSvg = strFromU8(await downloaded(page, "SVG"));
  const project = await downloaded(page, "保存项目");
  expect(JSON.parse(strFromU8(project)).data.afterimage).toEqual({
    spacing: 30,
    count: 4,
  });
  await slider(page, "残影数量", 1);
  await expect(preview.locator("[data-letter-afterimage] use")).toHaveCount(1);
  await page.getByLabel("启用文字残影", { exact: true }).uncheck();
  await expect(preview.locator("[data-letter-afterimage]")).toHaveCount(0);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "afterimage.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "bad-afterimage.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tool: "sound-lettering",
        data: {
          ...JSON.parse(strFromU8(project)).data,
          afterimage: { spacing: 30, count: 1000 },
        },
      }),
    ),
  });
  await expect(
    page.getByText("此项目与当前工具不兼容。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(savedSvg);
});

test("lettering hard shadows and continuous extrusion preserve foreground pixels and actual ZIP/PSD stacks", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("HH");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "旋转", 0);
  await slider(page, "字号", 180);
  await slider(page, "字间距", -30);
  await slider(page, "描边宽度", 0);
  await page
    .getByRole("button", { name: "编辑第 2 个字", exact: true })
    .click();
  await slider(page, "水平偏移", -80);
  const color = async (name: string, value: string) =>
    page.getByLabel(name, { exact: true }).evaluate((input, value) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  await color("填充", "#00ff00");
  const rgba = (bytes: Uint8Array) =>
    new Uint8Array(UPNG.toRGBA8(UPNG.decode(bytes.slice().buffer))[0]);
  const baseline = rgba(await downloaded(page, "PNG"));
  await page.getByLabel("启用投影或立体侧面", { exact: true }).check();
  await color("投影字面颜色", "#ff0000");
  await slider(page, "投影方向", 180);
  await slider(page, "投影长度", 30);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("[data-letter-shadow] use")).toHaveCount(1);
  await expect(preview.locator("defs [data-letter-index]")).toHaveCount(0);
  const fullSvg = strFromU8(await downloaded(page, "SVG"));
  expect(fullSvg.indexOf('data-letter-shadow="drop"')).toBeLessThan(
    fullSvg.indexOf("data-letter-index"),
  );
  const png = rgba(await downloaded(page, "PNG"));
  const solid = (pixels: Uint8Array, channel: number) => {
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (
        pixels[i + channel] > 245 &&
        pixels[i + 3] > 245 &&
        [0, 1, 2].every((c) => c === channel || pixels[i + c] < 10)
      )
        count++;
    return count;
  };
  expect(solid(png, 0)).toBeGreaterThan(500);
  expect(Math.abs(solid(png, 1) - solid(baseline, 1))).toBeLessThan(150);
  const compare = (a: Uint8Array, b: Uint8Array) => {
    let different = 0;
    for (let i = 0; i < a.length; i += 4)
      if (
        Math.abs(a[i + 3] - b[i + 3]) > 3 ||
        (a[i + 3] > 0 &&
          [0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 3))
      )
        different++;
    expect(different).toBeLessThan(1800 * 1000 * 0.002);
  };
  const compose = async (images: { data: string; x: number; y: number }[]) => {
    const encoded = await page.evaluate(async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const source of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${source.data}`;
        await image.decode();
        ctx.drawImage(image, source.x, source.y);
      }
      return canvas.toDataURL().split(",")[1];
    }, images);
    return rgba(new Uint8Array(Buffer.from(encoded, "base64")));
  };
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  const names = Object.keys(zip)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(names).toHaveLength(3);
  expect(names[0]).toContain("投影");
  expect(strFromU8(zip[names[0]])).not.toContain("data-letter-index");
  for (const name of names.slice(1))
    expect(strFromU8(zip[name])).not.toContain("data-letter-shadow");
  compare(
    png,
    await compose(
      names.map((name) => ({
        data: Buffer.from(zip[name.replace(/\.svg$/, ".png")]).toString(
          "base64",
        ),
        x: 0,
        y: 0,
      })),
    ),
  );
  initializeCanvas(
    () => {
      throw new Error("PSD test must decode pixels without a canvas");
    },
    (width, height) =>
      ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
        colorSpace: "srgb",
      }) as ImageData,
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    useImageData: true,
    skipCompositeImageData: true,
  });
  expect(psd.children?.map((layer) => layer.name)).toEqual([
    "投影",
    "1-H",
    "2-H",
  ]);
  compare(
    png,
    await compose(
      psd.children!.map((layer) => ({
        data: Buffer.from(
          UPNG.encode(
            [layer.imageData!.data.slice().buffer],
            layer.imageData!.width,
            layer.imageData!.height,
            0,
          ),
        ).toString("base64"),
        x: layer.left ?? 0,
        y: layer.top ?? 0,
      })),
    ),
  );
  await page.getByLabel("拟声文字", { exact: true }).fill("H");
  await slider(page, "投影方向", 0);
  const drop = rgba(await downloaded(page, "PNG"));
  await page.getByLabel("投影模式", { exact: true }).selectOption("extrude");
  await expect(preview.locator("[data-letter-shadow] use")).toHaveCount(60);
  expect(solid(rgba(await downloaded(page, "PNG")), 0)).toBeGreaterThan(
    solid(drop, 0) + 500,
  );
  const extrusionSvg = strFromU8(await downloaded(page, "SVG"));
  const project = await downloaded(page, "保存项目");
  expect(JSON.parse(strFromU8(project)).data.shadow).toEqual({
    type: "extrude",
    angle: 0,
    distance: 30,
    color: "#ff0000",
  });
  await slider(page, "投影长度", 0);
  await expect(preview.locator("[data-letter-shadow]")).toHaveCount(0);
  const zero = await downloaded(page, "PNG");
  const zeroZip = unzipSync(await downloaded(page, "图层 ZIP"));
  expect(
    Object.keys(zeroZip).filter(
      (name) => name.endsWith(".svg") && name !== "合成.svg",
    ),
  ).toHaveLength(1);
  await page.getByLabel("启用投影或立体侧面", { exact: true }).uncheck();
  expect(
    Buffer.from(await downloaded(page, "PNG")).equals(Buffer.from(zero)),
  ).toBe(true);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "shadow.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(extrusionSvg);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(extrusionSvg);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "invalid-shadow.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tool: "sound-lettering",
        data: {
          ...JSON.parse(strFromU8(project)).data,
          shadow: {
            type: "extrude",
            angle: 0,
            distance: 1000,
            color: "#ff0000",
          },
        },
      }),
    ),
  });
  await expect(
    page.getByText("此项目与当前工具不兼容。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(extrusionSvg);
});

test("lettering exports real shaped glyphs, exact layer alignment, vertical and RTL layouts and restored projects", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("We\u0301甲");
  await expect(page.locator(".character-buttons button")).toHaveCount(3);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("text")).toHaveCount(0);
  const glyph = preview.locator("path").first();
  const bold = await glyph.getAttribute("d");
  await page.getByLabel("粗体", { exact: true }).uncheck();
  expect(await glyph.getAttribute("d")).not.toBe(bold);
  await slider(page, "旋转", 0);
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await slider(page, "字间距", 16);
  await page
    .getByRole("button", { name: "编辑第 2 个字", exact: true })
    .click();
  await slider(page, "水平偏移", 23);
  await slider(page, "垂直偏移", -17);
  await slider(page, "单字旋转", 40);
  const svg = strFromU8(await downloaded(page, "SVG"));
  expect(svg).not.toContain("<text");
  expect(svg).not.toContain("font-family");
  expect(svg).toContain("<title>e\u0301</title>");
  expect(svg).toContain("rotate(40)");
  const files = unzipSync(await downloaded(page, "图层 ZIP"));
  const layerSvg = Object.keys(files)
    .filter((name) => name.endsWith(".svg") && name !== "合成.svg")
    .sort();
  expect(layerSvg).toHaveLength(3);
  const fullPositions = positions(svg);
  for (const [index, filename] of layerSvg.entries()) {
    expect(positions(strFromU8(files[filename]))).toEqual([
      fullPositions[index],
    ]);
    expect(strFromU8(files[filename])).not.toContain("<text");
  }
  const image = UPNG.decode(files["合成.png"].slice().buffer);
  const pixels = new Uint8Array(UPNG.toRGBA8(image)[0]);
  expect([image.width, image.height]).toEqual([1800, 1000]);
  expect(pixels.some((value, index) => index % 4 === 3 && value > 200)).toBe(
    true,
  );
  expect(pixels[3]).toBe(0);
  const reconstructedPng = await page.evaluate(
    async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      const ctx = canvas.getContext("2d")!;
      for (const data of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        ctx.drawImage(image, 0, 0);
      }
      return canvas.toDataURL().split(",")[1];
    },
    layerSvg.map((name) =>
      Buffer.from(files[name.replace(/\.svg$/, ".png")]).toString("base64"),
    ),
  );
  const reconstructed = new Uint8Array(
    UPNG.toRGBA8(
      UPNG.decode(
        new Uint8Array(Buffer.from(reconstructedPng, "base64")).buffer,
      ),
    )[0],
  );
  let different = 0;
  for (let index = 0; index < pixels.length; index += 4)
    if (
      pixels[index + 3] !== reconstructed[index + 3] ||
      (pixels[index + 3] > 0 &&
        [0, 1, 2].some(
          (channel) =>
            Math.abs(pixels[index + channel] - reconstructed[index + channel]) >
            3,
        ))
    )
      different++;
  expect(different).toBeLessThan(1800 * 1000 * 0.001);
  const psd = readPsd(await downloaded(page, "PSD"), {
    skipCompositeImageData: true,
    skipLayerImageData: true,
  });
  expect([psd.width, psd.height]).toEqual([1800, 1000]);
  expect(psd.children?.map((layer) => layer.name)).toEqual([
    "1-W",
    "2-e\u0301",
    "3-甲",
  ]);
  await page.getByLabel("SVG 字形转路径", { exact: true }).uncheck();
  expect(strFromU8(await downloaded(page, "SVG"))).toContain("<text");
  await expect(preview.locator("text")).toHaveCount(0);
  expect(
    Buffer.from(await downloaded(page, "PNG")).equals(
      Buffer.from(files["合成.png"]),
    ),
  ).toBe(true);
  await page.getByLabel("SVG 字形转路径", { exact: true }).check();
  await page.getByLabel("拟声文字", { exact: true }).fill("甲乙丙");
  await page.getByLabel("文字方向", { exact: true }).selectOption("vertical");
  const vertical = positions(strFromU8(await downloaded(page, "SVG")));
  expect(vertical.map((point) => point.x)).toEqual([450, 450, 450]);
  expect(vertical[1].y - vertical[0].y).toBe(146);
  await page.getByLabel("文字方向", { exact: true }).selectOption("rtl");
  const rtl = strFromU8(await downloaded(page, "SVG"));
  expect(positions(rtl).map((point) => point.index)).toEqual([2, 1, 0]);
  const project = await downloaded(page, "保存项目");
  await page.getByLabel("拟声文字", { exact: true }).fill("另一种声音");
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "lettering.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(rtl);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(rtl);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tool: "sound-lettering",
        data: { ...JSON.parse(strFromU8(project)).data, size: 9999 },
      }),
    ),
  });
  await expect(
    page.getByText("此项目与当前工具不兼容。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(rtl);
});

test("lettering geometric gradients follow actual glyph bounds, reverse density and persist through exports and reload", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("H");
  await slider(page, "字号", 200);
  await slider(page, "描边宽度", 0);
  await slider(page, "旋转", 0);
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await page
    .getByLabel("字面填充", { exact: true })
    .selectOption("dotGradient");
  await slider(page, "图案间距", 8);
  await slider(page, "图案角度", 0);
  await slider(page, "渐变终点覆盖率", 100);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  const gradient = preview.locator('[data-letter-tone="dotGradient"]');
  const box = await preview.evaluate((element) => {
    const root = element.querySelector("svg")!;
    const glyph = element.querySelector(
      '[data-letter-index="0"]',
    ) as SVGGraphicsElement;
    const bbox = glyph.getBBox();
    const matrix = root
      .getScreenCTM()!
      .inverse()
      .multiply(glyph.getScreenCTM()!);
    const points = [
      [bbox.x, bbox.y],
      [bbox.x, bbox.y + bbox.height],
      [bbox.x + bbox.width, bbox.y],
      [bbox.x + bbox.width, bbox.y + bbox.height],
    ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
    return {
      minX: Math.min(...points.map((p) => p.x)),
      minY: Math.min(...points.map((p) => p.y)),
      maxX: Math.max(...points.map((p) => p.x)),
      maxY: Math.max(...points.map((p) => p.y)),
    };
  });
  const measured = (await gradient.getAttribute("data-gradient-bounds"))!
    .split(" ")
    .map(Number);
  for (const [index, value] of [
    box.minX,
    box.minY,
    box.maxX,
    box.maxY,
  ].entries())
    expect(Math.abs(value - measured[index])).toBeLessThan(0.05);
  const bands = async () => {
    const image = UPNG.decode((await downloaded(page, "PNG")).slice().buffer);
    const pixels = new Uint8Array(UPNG.toRGBA8(image)[0]);
    const result = [
      { ink: 0, white: 0 },
      { ink: 0, white: 0 },
    ];
    for (let y = Math.floor(box.minY * 2); y < Math.ceil(box.maxY * 2); y++)
      for (let x = Math.floor(box.minX * 2); x < Math.ceil(box.maxX * 2); x++) {
        const t = (y / 2 - box.minY) / (box.maxY - box.minY);
        const band = t < 0.3 ? 0 : t > 0.7 ? 1 : -1;
        if (band < 0) continue;
        const index = (y * image.width + x) * 4;
        if (pixels[index + 3] < 250) continue;
        if (
          pixels[index] < 80 &&
          pixels[index + 1] < 80 &&
          pixels[index + 2] < 80
        )
          result[band].ink++;
        if (
          pixels[index] > 245 &&
          pixels[index + 1] > 245 &&
          pixels[index + 2] > 245
        )
          result[band].white++;
      }
    return result.map((value) => value.ink / (value.ink + value.white));
  };
  const forward = await bands();
  expect(forward[1]).toBeGreaterThan(forward[0] + 0.35);
  const radii = await gradient
    .locator("circle")
    .evaluateAll((elements) =>
      elements.map((element) => Number(element.getAttribute("r"))),
    );
  expect(new Set(radii).size).toBeGreaterThan(3);
  await slider(page, "渐变方向", 270);
  const reverse = await bands();
  expect(reverse[0]).toBeGreaterThan(reverse[1] + 0.35);
  await slider(page, "渐变起点覆盖率", 0);
  await slider(page, "渐变终点覆盖率", 0);
  await expect(gradient.locator("circle")).toHaveCount(0);
  await slider(page, "渐变终点覆盖率", 85);
  const vector = strFromU8(await downloaded(page, "SVG"));
  expect(vector).not.toContain("<pattern");
  expect(vector).not.toContain('opacity="');
  const project = await downloaded(page, "保存项目");
  await page.getByLabel("字面填充", { exact: true }).selectOption("solid");
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "gradient.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(vector);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(vector);
  await page.getByLabel("拟声文字", { exact: true }).fill("W");
  await slider(page, "图案间距", 2);
  expect(await gradient.locator("circle").count()).toBeLessThanOrEqual(4096);
  expect(
    Number(await gradient.getAttribute("data-gradient-spacing")),
  ).toBeGreaterThan(2);
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  expect(strFromU8(zip["01-1-W.svg"])).toContain(
    'data-letter-tone="dotGradient"',
  );
  const psd = readPsd(await downloaded(page, "PSD"), {
    skipCompositeImageData: true,
    skipLayerImageData: true,
  });
  expect(psd.children?.map((layer) => layer.name)).toEqual(["1-W"]);
});

test("lettering screentone and line fills paint real opaque ink over white glyphs and restore without altering the layout", async ({
  page,
}) => {
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("甲");
  await slider(page, "字号", 200);
  await slider(page, "描边宽度", 0);
  await slider(page, "旋转", 0);
  await page.getByLabel("斜体", { exact: true }).uncheck();
  await page.getByLabel("字面填充", { exact: true }).selectOption("dots");
  await slider(page, "图案角度", 0);
  const preview = page.getByRole("img", { name: "拟声字预览" });
  await expect(preview.locator("pattern circle")).toHaveCount(1);
  const density = async () => {
    const image = UPNG.decode((await downloaded(page, "PNG")).slice().buffer);
    const pixels = new Uint8Array(UPNG.toRGBA8(image)[0]);
    let ink = 0,
      white = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] < 250) continue;
      if (
        pixels[index] < 80 &&
        pixels[index + 1] < 80 &&
        pixels[index + 2] < 80
      )
        ink++;
      if (
        pixels[index] > 245 &&
        pixels[index + 1] > 245 &&
        pixels[index + 2] > 245
      )
        white++;
    }
    return { ink, white, fraction: ink / (ink + white) };
  };
  await slider(page, "墨色覆盖率", 15);
  const sparse = await density();
  expect(sparse.ink).toBeGreaterThan(0);
  expect(sparse.white).toBeGreaterThan(sparse.ink);
  await slider(page, "墨色覆盖率", 70);
  const dense = await density();
  expect(dense.fraction).toBeGreaterThan(sparse.fraction + 0.3);
  const dots = strFromU8(await downloaded(page, "SVG"));
  expect(dots).toContain("<circle");
  expect(dots).not.toContain('opacity="');
  await page.getByLabel("字面填充", { exact: true }).selectOption("lines");
  await expect(preview.locator("pattern rect")).toHaveCount(1);
  expect(await density()).not.toEqual(dense);
  const vector = strFromU8(await downloaded(page, "SVG"));
  const project = await downloaded(page, "保存项目");
  await page.getByLabel("字面填充", { exact: true }).selectOption("solid");
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "tone.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(vector);
  await page.getByLabel("拟声文字", { exact: true }).fill("甲乙");
  await page
    .getByRole("button", { name: "编辑第 2 个字", exact: true })
    .click();
  await slider(page, "水平偏移", -150);
  const files = unzipSync(await downloaded(page, "图层 ZIP"));
  const layers = Object.keys(files)
    .filter((name) => name.endsWith(".png") && name !== "合成.png")
    .sort();
  const combined = await page.evaluate(
    async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1000;
      for (const data of images) {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        canvas.getContext("2d")!.drawImage(image, 0, 0);
      }
      return canvas.toDataURL().split(",")[1];
    },
    layers.map((name) => Buffer.from(files[name]).toString("base64")),
  );
  const actual = new Uint8Array(
    UPNG.toRGBA8(UPNG.decode(files["合成.png"].slice().buffer))[0],
  );
  const restored = new Uint8Array(
    UPNG.toRGBA8(
      UPNG.decode(new Uint8Array(Buffer.from(combined, "base64")).buffer),
    )[0],
  );
  let changed = 0;
  for (let index = 0; index < actual.length; index += 4)
    if (
      actual[index + 3] !== restored[index + 3] ||
      (actual[index + 3] > 0 &&
        [0, 1, 2].some(
          (channel) =>
            Math.abs(actual[index + channel] - restored[index + channel]) > 3,
        ))
    )
      changed++;
  expect(changed).toBeLessThan(1800);
});

test("static WOFF2 font import draws real bold outlines without white pixels when the primary outline is zero", async ({
  page,
}) => {
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("WOW");
  await page
    .getByLabel("导入本地字体", { exact: true })
    .setInputFiles(
      "node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2",
    );
  await expect(page.getByLabel("字体", { exact: true })).toHaveValue(
    "用户拟声字体",
  );
  await slider(page, "描边宽度", 0);
  const svg = strFromU8(await downloaded(page, "SVG"));
  expect(svg).toContain("<path");
  expect(svg).not.toContain("<text");
  expect(svg).not.toContain('stroke="#ffffff"');
  const image = UPNG.decode((await downloaded(page, "PNG")).slice().buffer);
  const pixels = new Uint8Array(UPNG.toRGBA8(image)[0]);
  expect(pixels.some((value, index) => index % 4 === 3 && value > 200)).toBe(
    true,
  );
  expect(
    pixels.some(
      (value, index) =>
        index % 4 === 0 &&
        value > 180 &&
        pixels[index + 1] > 180 &&
        pixels[index + 2] > 180 &&
        pixels[index + 3] > 128,
    ),
  ).toBe(false);
});

test("lettering concentric outline layers color actual exported pixels, round-trip and remove without changing glyph position", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("拟声文字", { exact: true }).fill("甲");
  const plain = strFromU8(await downloaded(page, "SVG"));
  const original = UPNG.decode((await downloaded(page, "PNG")).slice().buffer);
  const pixels = new Uint8Array(UPNG.toRGBA8(original)[0]);
  const hasRed = (data: Uint8Array) =>
    data.some(
      (value, index) =>
        index % 4 === 0 &&
        value > 140 &&
        data[index + 1] < 90 &&
        data[index + 2] < 90 &&
        data[index + 3] > 200,
    );
  const hasBlue = (data: Uint8Array) =>
    data.some(
      (value, index) =>
        index % 4 === 0 &&
        value < 80 &&
        data[index + 1] > 70 &&
        data[index + 1] < 150 &&
        data[index + 2] > 140 &&
        data[index + 3] > 200,
    );
  expect(hasRed(pixels)).toBe(false);
  expect(hasBlue(pixels)).toBe(false);
  await page.getByRole("button", { name: "添加外描边", exact: true }).click();
  await page.getByLabel("外描边 1 颜色", { exact: true }).evaluate((input) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "#bc2222");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByRole("button", { name: "添加外描边", exact: true }).click();
  await page.getByLabel("外描边 2 颜色", { exact: true }).evaluate((input) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "#2266cc");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await slider(page, "外描边 2 厚度", 6);
  const outlined = strFromU8(await downloaded(page, "SVG"));
  expect(positions(outlined)).toEqual(positions(plain));
  const image = UPNG.decode((await downloaded(page, "PNG")).slice().buffer);
  const colored = new Uint8Array(UPNG.toRGBA8(image)[0]);
  expect(hasRed(colored)).toBe(true);
  expect(hasBlue(colored)).toBe(true);
  expect(
    colored.filter((value, index) => index % 4 === 3 && value > 0).length,
  ).toBeGreaterThan(
    pixels.filter((value, index) => index % 4 === 3 && value > 0).length,
  );
  const zip = unzipSync(await downloaded(page, "图层 ZIP"));
  expect(strFromU8(zip["01-1-甲.svg"])).toBe(outlined);
  expect(
    hasRed(
      new Uint8Array(
        UPNG.toRGBA8(UPNG.decode(zip["01-1-甲.png"].slice().buffer))[0],
      ),
    ),
  ).toBe(true);
  const project = await downloaded(page, "保存项目");
  expect(JSON.parse(strFromU8(project)).data.outerOutlines).toEqual([
    { color: "#bc2222", width: 4 },
    { color: "#2266cc", width: 6 },
  ]);
  await page.getByRole("button", { name: "删除外描边 2", exact: true }).click();
  await slider(page, "外描边 1 厚度", 0);
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(plain);
  await page.getByRole("button", { name: "删除外描边 1", exact: true }).click();
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "outlines.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(outlined);
});

test("local lettering fonts remain private in memory, reject bad files, require reimport after reload and fit mobile", async ({
  page,
}) => {
  test.setTimeout(120000);
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await page.goto("/tools/giongo");
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("导入本地字体", { exact: true })
    .setInputFiles("public/fonts/NotoSansSC.ttf");
  await expect(page.getByLabel("字体", { exact: true })).toHaveValue(
    "用户拟声字体",
  );
  await expect(
    page.getByText(
      "字体仅在当前页面内存中使用，不上传、不存入项目；重新打开后请再次导入。",
      { exact: true },
    ),
  ).toBeVisible();
  const vector = strFromU8(await downloaded(page, "SVG"));
  expect(vector).toContain('data-letter-form="path"');
  expect(vector).not.toContain("<text");
  const project = JSON.parse(strFromU8(await downloaded(page, "保存项目")));
  expect(project.data.family).toBe("用户拟声字体");
  expect(Object.keys(project.data).sort()).toEqual(
    [
      "text",
      "size",
      "rotation",
      "spacing",
      "bend",
      "fill",
      "outline",
      "outlineWidth",
      "family",
      "offsets",
      "outlineGlyphs",
      "direction",
      "bold",
      "italic",
    ].sort(),
  );
  expect(JSON.stringify(project).length).toBeLessThan(1000);
  expect(
    await page.evaluate(() => localStorage.getItem("oy-lettering")!.length),
  ).toBeLessThan(1000);
  await page.getByLabel("导入本地字体", { exact: true }).setInputFiles({
    name: "broken.ttf",
    mimeType: "font/ttf",
    buffer: Buffer.from("not a font"),
  });
  await expect(page.getByLabel("导入本地字体", { exact: true })).toBeEnabled();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(vector);
  expect(posts).toEqual([]);
  await page.reload();
  await expect(
    page.getByText("已载入本地思源黑体，可导出独立字形路径。", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("字体", { exact: true })).toHaveValue(
    "用户拟声字体",
  );
  await expect(page.getByText(/当前文字使用系统字形回退/)).toBeVisible();
  const fallback = strFromU8(await downloaded(page, "SVG"));
  expect(fallback).toContain("<text");
  await page
    .getByLabel("导入本地字体", { exact: true })
    .setInputFiles("public/fonts/NotoSansSC.ttf");
  await expect(
    page.getByText(
      "字体仅在当前页面内存中使用，不上传、不存入项目；重新打开后请再次导入。",
      { exact: true },
    ),
  ).toBeVisible();
  expect(strFromU8(await downloaded(page, "SVG"))).toBe(vector);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
