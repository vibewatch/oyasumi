import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import * as UPNG from "upng-js";
import { strFromU8, unzipSync } from "fflate";
import {
  motionPatterns,
  motionPresets,
  motionOffset,
  renderMotion,
  defaultMotionSettings,
  type MotionLayer,
  type WiggleProject,
} from "../../src/lib/animation";
import {
  bakeMotionMasks,
  packMotionMasks,
} from "../../src/lib/animation-masks";

function png(
  bytes: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
) {
  return Buffer.from(UPNG.encode([bytes.slice().buffer], width, height, 0));
}

function maskPng(mask: Uint8ClampedArray, width: number, height: number) {
  const rgba = new Uint8Array(width * height * 4);
  mask.forEach((value, i) => {
    rgba[i * 4] = value;
    rgba[i * 4 + 3] = 255;
  });
  return `data:image/png;base64,${png(rgba, width, height).toString("base64")}`;
}

function fixture() {
  const width = 64,
    height = 48;
  const source = new Uint8ClampedArray(width * height * 4);
  const masks = Array.from({ length: 9 }, (_, layer) =>
    Uint8ClampedArray.from(
      { length: width * height },
      (_, i) => (i * 13 + Math.floor(i / width) * 7 + layer * 19) % 256,
    ),
  );
  const fixed = Uint8ClampedArray.from({ length: width * height }, (_, i) =>
    i % width >= 24 && i % width < 30 && Math.floor(i / width) < 20 ? 255 : 0,
  );
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      source.set([x * 3, y * 4, (x + y) * 2, 255], (y * width + x) * 4);
  const layers: MotionLayer[] = Array.from({ length: 9 }, (_, i) => ({
    pattern: i === 0 ? "Sway" : i % 2 ? "Breathe" : "Wave",
    amplitude: i === 0 ? 7.31 : 0.63,
    speed: 1.37,
    direction: 17.3 + i * 7,
    phase: 0.173 + i * 0.01,
    pivot: [0.31 + i * 0.02, 0.43],
    root: 5 + i,
    blur: i < 2 ? 4 : 0,
    outward: i === 0,
    parent: i === 1 ? 0 : -1,
  }));
  const project: WiggleProject = {
    version: 1,
    image: `data:image/png;base64,${png(source, width, height).toString("base64")}`,
    masks: masks.map((mask) => maskPng(mask, width, height)),
    fixedMask: maskPng(fixed, width, height),
    layers,
  };
  return { width, height, source, masks, fixed, layers, project };
}

async function open(page: Page, project: WiggleProject) {
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "pipeline.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
}

async function prepare(page: Page) {
  await page.goto("/tools/yurashie");
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.getByLabel("显示彩色蒙版", { exact: true }).uncheck();
}

async function pixels(page: Page) {
  return page.locator(".animation-stage canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    return Array.from(
      canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
        .data,
    );
  });
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}

function decode(bytes: Uint8Array) {
  return new Uint8Array(
    UPNG.toRGBA8(UPNG.decode(Uint8Array.from(bytes).buffer))[0],
  );
}

function samplePoint(
  pixel: number,
  layers: MotionLayer[],
  weights: Uint8ClampedArray[],
  width: number,
  height: number,
) {
  const x = pixel % width,
    y = Math.floor(pixel / width);
  const point = [x, y];
  layers.forEach((layer, i) => {
    const pivot = layer.pivot ?? [0.5, 0.5];
    const [dx, dy] = motionOffset(
      layer.pattern,
      (layer.phase ?? 0) * Math.PI * 2,
      (x / width - pivot[0]) * 2,
      (y / height - pivot[1]) * 2,
    );
    const angle = (layer.direction * Math.PI) / 180;
    const t = layer.root
      ? Math.min(
          1,
          Math.hypot(x - pivot[0] * width, y - pivot[1] * height) / layer.root,
        )
      : 1;
    const strength =
      (weights[i][pixel] / 255) * t * t * (3 - 2 * t) * layer.amplitude;
    point[0] -= (dx * Math.cos(angle) - dy * Math.sin(angle)) * strength;
    point[1] -= (dx * Math.sin(angle) + dy * Math.cos(angle)) * strength;
  });
  return point;
}

test("real WebGL2 matches the CPU reference for all motion patterns with baked weights", async ({
  page,
}) => {
  const data = fixture();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await prepare(page);
  for (const pattern of motionPatterns) {
    data.layers[0].pattern = pattern;
    await open(page, data.project);
    await expect(page.getByLabel("运动模式", { exact: true })).toHaveValue(
      pattern,
    );
    await page
      .getByRole("button", { name: "重置时间与物理", exact: true })
      .click();
    await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
      "data-renderer",
      "webgl2",
    );
    const expected = new Uint8ClampedArray(data.source.length);
    const weights = bakeMotionMasks(
      data.masks,
      data.layers,
      data.width,
      data.height,
      data.fixed,
    );
    renderMotion(
      data.source,
      weights,
      data.layers,
      data.width,
      data.height,
      0,
      expected,
    );
    await expect
      .poll(
        async () => {
          const actual = await pixels(page),
            invalid: { pixel: number; point: number[]; sampled: number[] }[] =
              [];
          let rounded = 0;
          for (let i = 0; i < actual.length; i += 4) {
            if (actual.slice(i, i + 4).every((v, c) => v === expected[i + c]))
              continue;
            const point = samplePoint(
              i / 4,
              data.layers,
              weights,
              data.width,
              data.height,
            );
            const sampled = [actual[i] / 3, actual[i + 1] / 4];
            // GPU sine accuracy can flip nearest-neighbor sampling at subpixel boundaries, not arbitrary pixels.
            const boundaryOnly = sampled.every((value, axis) => {
              const reference = Math.max(
                0,
                Math.min(
                  (axis === 0 ? data.width : data.height) - 1,
                  Math.round(point[axis]),
                ),
              );
              return (
                value === reference ||
                (Number.isInteger(value) &&
                  Math.abs(value - reference) === 1 &&
                  Math.abs(point[axis] - Math.floor(point[axis]) - 0.5) < 0.01)
              );
            });
            if (
              boundaryOnly &&
              actual[i + 2] === (sampled[0] + sampled[1]) * 2 &&
              actual[i + 3] === 255
            )
              rounded++;
            else if (invalid.length < 6)
              invalid.push({ pixel: i / 4, point, sampled });
          }
          return {
            invalid,
            excessiveRounding:
              rounded > Math.ceil(data.width * data.height * 0.01),
          };
        },
        { message: `${pattern}: GPU must match the independent CPU path` },
      )
      .toEqual({ invalid: [], excessiveRounding: false });
  }
  expect(errors).toEqual([]);
});

test("CPU fallback retains the same baked-mask rendering when WebGL2 is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      return type === "webgl2"
        ? null
        : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  const data = fixture();
  data.project.fixedBlur = 6;
  await prepare(page);
  data.project.global = {
    strength: 0.65,
    timeScale: 1.7,
    loopSync: true,
    loopLength: 1.5,
  };
  data.layers[0].reverse = true;
  await open(page, data.project);
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "data-renderer",
    "cpu",
  );
  const expected = new Uint8ClampedArray(data.source.length);
  renderMotion(
    data.source,
    bakeMotionMasks(
      data.masks,
      data.layers,
      data.width,
      data.height,
      data.fixed,
      data.project.fixedBlur,
    ),
    data.layers,
    data.width,
    data.height,
    0,
    expected,
    {},
    data.project.global,
  );
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(expected)),
    )
    .toBe(true);
});

test("parent-only coverage can be physically dragged and gaze returns to rest after leaving", async ({
  page,
}) => {
  const data = fixture();
  data.layers.forEach((layer, i) =>
    Object.assign(layer, {
      pattern: "Still",
      amplitude: 0,
      root: 0,
      blur: 0,
      physics: i === 0 ? 1 : 0,
    }),
  );
  data.masks.forEach((mask, i) => mask.fill(i === 1 ? 255 : 0));
  data.fixed.fill(0);
  data.project.masks = data.masks.map((mask) =>
    maskPng(mask, data.width, data.height),
  );
  data.project.fixedMask = maskPng(data.fixed, data.width, data.height);
  await prepare(page);
  await open(page, data.project);
  await page.getByRole("button", { name: "拖动物理", exact: true }).click();
  const canvas = page.locator(".animation-stage canvas");
  await canvas.scrollIntoViewIfNeeded();
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
    )
    .toBe(true);
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5, {
    steps: 6,
  });
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
    )
    .toBe(false);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect
    .poll(
      async () =>
        Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
      { timeout: 8000 },
    )
    .toBe(true);
  await page.getByLabel("视线跟踪", { exact: true }).press("End");
  await canvas.scrollIntoViewIfNeeded();
  const gazeBox = (await canvas.boundingBox())!;
  await page.mouse.move(
    gazeBox.x + gazeBox.width * 0.75,
    gazeBox.y + gazeBox.height * 0.5,
  );
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
    )
    .toBe(false);
  await page.mouse.move(0, 0);
  await expect
    .poll(
      async () =>
        Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
      { timeout: 8000 },
    )
    .toBe(true);
});

test("editable masks and fixed coverage persist while Godot receives baked parent and feather weights", async ({
  page,
}) => {
  const data = fixture();
  await prepare(page);
  await open(page, data.project);
  await expect(page.getByLabel("运动模式", { exact: true })).toHaveValue(
    "Sway",
  );
  const saved = JSON.parse(
    (await download(page, "保存项目")).toString(),
  ) as WiggleProject;
  expect(saved.layers).toEqual(data.layers);
  expect(decode(Buffer.from(saved.fixedMask!.split(",")[1], "base64"))).toEqual(
    decode(Buffer.from(data.project.fixedMask!.split(",")[1], "base64")),
  );
  for (let i = 0; i < 9; i++)
    expect(decode(Buffer.from(saved.masks[i].split(",")[1], "base64"))).toEqual(
      decode(Buffer.from(data.project.masks[i].split(",")[1], "base64")),
    );
  const files = unzipSync(await download(page, "Godot 4 ZIP"));
  const packed = packMotionMasks(
    bakeMotionMasks(
      data.masks,
      data.layers,
      data.width,
      data.height,
      data.fixed,
    ),
  );
  for (let i = 0; i < 3; i++)
    expect(decode(files[`oyasumi_wiggle/mask-${i + 1}.png`])).toEqual(
      packed[i],
    );
  expect(
    JSON.parse(strFromU8(files["oyasumi_wiggle/params.json"])),
  ).toMatchObject({ masksBaked: true, layers: data.layers });
  expect(strFromU8(files["oyasumi_wiggle/controller.gd"])).toContain(
    "func _unhandled_input",
  );
  const invalid = structuredClone(data.project);
  invalid.layers[0].parent = 1;
  await open(page, invalid);
  await expect(page.locator(".status-message")).toContainText("不是有效");
  expect(
    JSON.parse((await download(page, "保存项目")).toString()).layers,
  ).toEqual(data.layers);
  await open(page, saved);
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  expect(
    JSON.parse((await download(page, "保存项目")).toString()).layers,
  ).toEqual(data.layers);
});

test("lasso, source-color filling and root gradients edit real masks; fixed feather reaches PNG, Godot and restored projects", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const data = fixture();
  data.masks.forEach((mask) => mask.fill(0));
  data.fixed.fill(0);
  for (const left of [4, 42])
    for (let y = 4; y < 16; y++)
      for (let x = left; x < left + 10; x++)
        data.source.set([40, 90, 230, 255], (y * data.width + x) * 4);
  data.layers[0].amplitude = 20;
  data.project.image = `data:image/png;base64,${png(data.source, data.width, data.height).toString("base64")}`;
  data.project.masks = data.masks.map((mask) =>
    maskPng(mask, data.width, data.height),
  );
  data.project.fixedMask = maskPng(data.fixed, data.width, data.height);
  await prepare(page);
  await open(page, data.project);
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  const canvas = page.locator(".animation-stage canvas");
  const save = async () =>
    JSON.parse((await download(page, "保存项目")).toString()) as WiggleProject;
  const mask = (url: string) => {
    const rgba = decode(Buffer.from(url.split(",")[1], "base64"));
    return Uint8ClampedArray.from(
      { length: data.width * data.height },
      (_, i) => rgba[i * 4],
    );
  };
  const gesture = async (points: [number, number][], cancel = false) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(
      box.x + (points[0][0] / data.width) * box.width,
      box.y + (points[0][1] / data.height) * box.height,
    );
    await page.mouse.down();
    for (const [x, y] of points.slice(1))
      await page.mouse.move(
        box.x + (x / data.width) * box.width,
        box.y + (y / data.height) * box.height,
      );
    if (cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
  };
  await page.getByRole("button", { name: "颜色填充", exact: true }).click();
  await page.getByLabel("颜色容差", { exact: true }).press("Home");
  await gesture([[8, 8]]);
  let saved = await save();
  expect(mask(saved.masks[0])[8 * data.width + 8]).toBe(255);
  expect(mask(saved.masks[0])[8 * data.width + 46]).toBe(0);
  expect([...mask(saved.masks[0])].filter(Boolean)).toHaveLength(120);
  await page.getByLabel("只填充相邻颜色", { exact: true }).uncheck();
  await gesture([[8, 8]]);
  saved = await save();
  expect([...mask(saved.masks[0])].filter(Boolean)).toHaveLength(240);
  await page.getByRole("button", { name: "套索", exact: true }).click();
  await page.getByLabel("选区作用", { exact: true }).selectOption("fixed");
  await gesture([
    [6, 6],
    [12, 6],
    [12, 14],
    [6, 14],
  ]);
  saved = await save();
  expect([...mask(saved.fixedMask!)].filter(Boolean)).toHaveLength(48);
  expect(mask(saved.fixedMask!)[8 * data.width + 8]).toBe(255);
  expect([...mask(saved.masks[0])].filter(Boolean)).toHaveLength(240);
  const beforeCancel = saved.masks.map(mask);
  await page.getByLabel("选区作用", { exact: true }).selectOption("region");
  await gesture(
    [
      [20, 20],
      [30, 20],
      [30, 30],
      [20, 30],
    ],
    true,
  );
  expect((await save()).masks.map(mask)).toEqual(beforeCancel);
  await page.getByRole("button", { name: "线性渐变", exact: true }).click();
  await gesture([
    [4, 4],
    [14, 4],
  ]);
  saved = await save();
  expect(mask(saved.masks[0])[8 * data.width + 4]).toBe(13);
  expect(mask(saved.masks[0])[8 * data.width + 8]).toBe(115);
  expect(mask(saved.masks[0])[8 * data.width + 13]).toBe(242);
  expect(mask(saved.masks[0])[8 * data.width + 46]).toBe(255);
  expect([...mask(saved.masks[0])].filter(Boolean)).toHaveLength(240);
  await page.getByRole("button", { name: "套索", exact: true }).click();
  await page.getByLabel("选区作用", { exact: true }).selectOption("erase");
  await gesture([
    [44, 6],
    [48, 6],
    [48, 10],
    [44, 10],
  ]);
  saved = await save();
  expect(mask(saved.masks[0])[8 * data.width + 46]).toBe(0);
  expect(mask(saved.masks[0])[12 * data.width + 46]).toBe(255);
  expect([...mask(saved.masks[0])].filter(Boolean)).toHaveLength(224);
  await page.getByLabel("显示彩色蒙版", { exact: true }).uncheck();
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  const hard = unzipSync(await download(page, "PNG 序列 ZIP"));
  await page.getByLabel("固定区域羽化", { exact: true }).evaluate((element) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, "6");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "6",
  );
  saved = await save();
  expect(saved.fixedBlur).toBe(6);
  const files = unzipSync(await download(page, "Godot 4 ZIP"));
  const weights = bakeMotionMasks(
    saved.masks.map(mask),
    saved.layers,
    data.width,
    data.height,
    mask(saved.fixedMask!),
    6,
  );
  const packed = packMotionMasks(weights);
  for (let i = 0; i < 3; i++)
    expect(decode(files[`oyasumi_wiggle/mask-${i + 1}.png`])).toEqual(
      packed[i],
    );
  expect(weights[0][8 * data.width + 8]).toBe(0);
  const hardWeights = bakeMotionMasks(
    saved.masks.map(mask),
    saved.layers,
    data.width,
    data.height,
    mask(saved.fixedMask!),
  );
  expect(weights[0][8 * data.width + 13]).toBeLessThan(
    hardWeights[0][8 * data.width + 13],
  );
  const soft = unzipSync(await download(page, "PNG 序列 ZIP"));
  expect(decode(soft["frame-0001.png"])).not.toEqual(
    decode(hard["frame-0001.png"]),
  );
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(
        Buffer.from(decode(soft["frame-0001.png"])),
      ),
    )
    .toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await open(page, saved);
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "6",
  );
  expect((await save()).masks.map(mask)).toEqual(saved.masks.map(mask));
  const invalid = { ...saved, fixedBlur: -1 };
  await open(page, invalid);
  await expect(page.locator(".status-message")).toContainText("不是有效");
  expect((await save()).fixedBlur).toBe(6);
  const legacy = { ...saved };
  delete legacy.fixedBlur;
  await open(page, legacy);
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "0",
  );
});

test("larger source images retain resolution, scaled APNG has real dimensions and oversized frame buffers are rejected", async ({
  page,
}) => {
  await prepare(page);
  const width = 1024,
    height = 512;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++)
    rgba.set([i % 256, Math.floor(i / width) % 256, 96, 255], i * 4);
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: "large.png",
    mimeType: "image/png",
    buffer: png(rgba, width, height),
  });
  const canvas = page.locator(".animation-stage canvas");
  await expect(canvas).toHaveAttribute("width", "1024");
  await expect(canvas).toHaveAttribute("height", "512");
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  await page.getByLabel("图片导出比例", { exact: true }).selectOption("0.5");
  const apng = await download(page, "APNG");
  const decoded = UPNG.decode(
    apng.buffer.slice(apng.byteOffset, apng.byteOffset + apng.byteLength),
  );
  expect([decoded.width, decoded.height]).toEqual([512, 256]);
  await page.getByLabel("图片导出比例", { exact: true }).selectOption("1");
  await page.getByLabel("动画时长", { exact: true }).press("End");
  await page.getByLabel("导出帧率", { exact: true }).selectOption("30");
  await page.getByRole("button", { name: "APNG", exact: true }).click();
  await expect(page.locator(".status-message")).toContainText(
    "帧内存超过 256 MB",
  );
  await expect(
    page.getByRole("button", { name: "APNG", exact: true }),
  ).toBeEnabled();
});

test("same-sized image replacement and transparent padding preserve masks, physical pivots and real exported image pixels", async ({
  page,
}) => {
  const data = fixture();
  data.project.fixedBlur = 6;
  await prepare(page);
  await open(page, data.project);
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "6",
  );
  const replacement = data.source.slice();
  for (let i = 0; i < replacement.length; i += 4)
    replacement[i] = 255 - replacement[i];
  const replace = page.getByLabel("替换图片（保留蒙版）", { exact: true });
  await replace.setInputFiles({
    name: "expression.png",
    mimeType: "image/png",
    buffer: png(replacement, data.width, data.height),
  });
  await expect(page.locator(".status-message")).toContainText("图片已替换");
  const saved = JSON.parse(
    (await download(page, "保存项目")).toString(),
  ) as WiggleProject;
  expect(decode(Buffer.from(saved.image.split(",")[1], "base64"))).toEqual(
    new Uint8Array(replacement),
  );
  expect(saved.layers).toEqual(data.layers);
  for (let i = 0; i < 9; i++)
    expect(decode(Buffer.from(saved.masks[i].split(",")[1], "base64"))).toEqual(
      decode(Buffer.from(data.project.masks[i].split(",")[1], "base64")),
    );
  expect(saved.fixedBlur).toBe(6);
  await replace.setInputFiles({
    name: "wrong-size.png",
    mimeType: "image/png",
    buffer: png(new Uint8Array(4 * 4 * 4).fill(255), 4, 4),
  });
  await expect(page.locator(".status-message")).toContainText(
    "必须与当前画布尺寸相同",
  );
  expect(JSON.parse((await download(page, "保存项目")).toString()).image).toBe(
    saved.image,
  );
  await page.getByLabel("四周透明留白", { exact: true }).evaluate((element) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, "2");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByRole("button", { name: "增加透明留白", exact: true }).click();
  const canvas = page.locator(".animation-stage canvas");
  await expect(canvas).toHaveAttribute("width", "68");
  await expect(canvas).toHaveAttribute("height", "52");
  const padded = JSON.parse(
    (await download(page, "保存项目")).toString(),
  ) as WiggleProject;
  expect(padded.fixedBlur).toBe(6);
  for (let i = 0; i < 9; i++) {
    expect(padded.layers[i].pivot![0]).toBeCloseTo(
      (data.layers[i].pivot![0] * data.width + 2) / 68,
      12,
    );
    expect(padded.layers[i].pivot![1]).toBeCloseTo(
      (data.layers[i].pivot![1] * data.height + 2) / 52,
      12,
    );
    expect(padded.layers[i].amplitude).toBe(data.layers[i].amplitude);
  }
  const image = decode(Buffer.from(padded.image.split(",")[1], "base64"));
  expect(image.slice(0, 68 * 2 * 4).every((byte) => byte === 0)).toBe(true);
  for (let y = 0; y < data.height; y++)
    expect(
      image.slice(((y + 2) * 68 + 2) * 4, ((y + 2) * 68 + 66) * 4),
    ).toEqual(new Uint8Array(replacement.slice(y * 64 * 4, (y + 1) * 64 * 4)));
  for (let i = 0; i < 9; i++) {
    const mask = decode(Buffer.from(padded.masks[i].split(",")[1], "base64"));
    for (let y = 0; y < data.height; y++)
      for (let x = 0; x < data.width; x++)
        expect(mask[((y + 2) * 68 + x + 2) * 4]).toBe(
          data.masks[i][y * data.width + x],
        );
  }
  const fixed = decode(Buffer.from(padded.fixedMask!.split(",")[1], "base64"));
  for (let y = 0; y < data.height; y++)
    for (let x = 0; x < data.width; x++)
      expect(fixed[((y + 2) * 68 + x + 2) * 4]).toBe(
        data.fixed[y * data.width + x],
      );
  const files = unzipSync(await download(page, "Godot 4 ZIP"));
  expect(decode(files["oyasumi_wiggle/image.png"])).toEqual(image);
  await page.getByRole("button", { name: "试试小史莱姆", exact: true }).click();
  await open(page, padded);
  await expect(canvas).toHaveAttribute("width", "68");
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "6",
  );
  expect(
    JSON.parse((await download(page, "保存项目")).toString()).layers,
  ).toEqual(padded.layers);
});
test("global controls and reverse playback reach GPU preview, complete-cycle image exports and Godot material", async ({
  page,
}) => {
  const data = fixture();
  data.layers.forEach((layer, i) =>
    Object.assign(layer, {
      pattern: i === 0 ? "Bounce" : "Still",
      amplitude: i === 0 ? 7.7 : 0,
      speed: 2.3,
      reverse: i === 0,
      direction: 0,
      root: 0,
      blur: 0,
      parent: -1,
    }),
  );
  data.masks.forEach((mask, i) => mask.fill(i === 0 ? 255 : 0));
  data.fixed.fill(0);
  data.project.masks = data.masks.map((mask) =>
    maskPng(mask, data.width, data.height),
  );
  data.project.fixedMask = maskPng(data.fixed, data.width, data.height);
  data.project.global = {
    strength: 0.65,
    timeScale: 1.7,
    loopSync: true,
    loopLength: 1.5,
  };
  await prepare(page);
  await open(page, data.project);
  await expect(page.getByLabel("反向播放", { exact: true })).toBeChecked();
  await expect(page.getByLabel("同步循环", { exact: true })).toBeChecked();
  await expect(page.getByLabel("时间倍率", { exact: true })).toHaveValue("1.7");
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "data-renderer",
    "webgl2",
  );
  const at = (time: number) => {
    const output = new Uint8ClampedArray(data.source.length);
    renderMotion(
      data.source,
      data.masks,
      data.layers,
      data.width,
      data.height,
      time,
      output,
      {},
      data.project.global,
    );
    return output;
  };
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(at(0))),
    )
    .toBe(true);
  const sequence = unzipSync(await download(page, "PNG 序列 ZIP"));
  expect(Object.keys(sequence)).toHaveLength(18);
  for (const index of [0, 5, 11, 17])
    expect(
      decode(sequence[`frame-${String(index + 1).padStart(4, "0")}.png`]),
    ).toEqual(new Uint8Array(at(index / 12)));
  expect(at(0)).toEqual(at(1.5));
  expect(decode(sequence["frame-0001.png"])).not.toEqual(
    decode(sequence["frame-0018.png"]),
  );
  const apng = UPNG.decode(
    Uint8Array.from(await download(page, "APNG")).buffer,
  );
  expect(apng.frames).toHaveLength(18);
  expect(apng.frames.reduce((sum, frame) => sum + frame.delay, 0)).toBe(1500);
  const frames = UPNG.toRGBA8(apng);
  expect(new Uint8Array(frames[5])).toEqual(new Uint8Array(at(5 / 12)));
  const sheet = decode(await download(page, "12 帧 PNG 精灵图"));
  const lastTile = new Uint8Array(data.source.length);
  for (let y = 0; y < data.height; y++) {
    const start = ((data.height * 2 + y) * data.width * 4 + data.width * 3) * 4;
    lastTile.set(
      sheet.subarray(start, start + data.width * 4),
      y * data.width * 4,
    );
  }
  expect(lastTile).toEqual(new Uint8Array(at((11 / 12) * 1.5)));
  const files = unzipSync(await download(page, "Godot 4 ZIP"));
  const material = strFromU8(files["oyasumi_wiggle/motion.tres"]);
  expect(material).toContain("shader_parameter/global_strength = 0.65");
  expect(material).toContain("shader_parameter/global_speed = 1.7");
  expect(material).toContain("shader_parameter/loop_seconds = 1.5");
  expect(material).toContain(
    "shader_parameter/speeds = PackedFloat32Array(-2.3",
  );
  expect(
    JSON.parse(strFromU8(files["oyasumi_wiggle/params.json"])).global,
  ).toEqual(data.project.global);
  await page.evaluate(() => {
    const stats = { fps: 0, started: 0, stopped: 0 };
    Object.defineProperty(window, "animationRecording", { value: stats });
    const captureStream = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (fps = 0) {
      stats.fps = fps;
      return captureStream.call(this, fps);
    };
    const NativeRecorder = window.MediaRecorder;
    window.MediaRecorder = class extends NativeRecorder {
      start(timeslice?: number) {
        stats.started = performance.now();
        super.start(timeslice);
      }
      stop() {
        stats.stopped = performance.now();
        super.stop();
      }
    };
  });
  const video = await download(page, "录制 WebM · 1.5 秒");
  expect(Array.from(video.subarray(0, 4))).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  const recording = await page.evaluate(
    () =>
      (
        window as typeof window & {
          animationRecording: { fps: number; started: number; stopped: number };
        }
      ).animationRecording,
  );
  expect(recording.fps).toBe(12);
  expect(recording.stopped - recording.started).toBeGreaterThanOrEqual(1400);
  expect(recording.stopped - recording.started).toBeLessThan(4000);
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.getByLabel("全局强度", { exact: true }).press("Home");
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(data.source)),
    )
    .toBe(true);
  await page.getByLabel("全局强度", { exact: true }).press("ArrowRight");
  await page.getByLabel("全局强度", { exact: true }).press("End");
  await page.getByLabel("时间倍率", { exact: true }).press("Home");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const frozen = new Uint8ClampedArray(data.source.length);
  renderMotion(
    data.source,
    data.masks,
    data.layers,
    data.width,
    data.height,
    5,
    frozen,
    {},
    { ...data.project.global, strength: 3, timeScale: 0 },
  );
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(frozen)),
    )
    .toBe(true);
  await page.waitForTimeout(300);
  expect(Buffer.from(await pixels(page))).toEqual(Buffer.from(frozen));
});

test("playback settings survive automatic save and invalid clocks leave the project intact; legacy projects reset globals", async ({
  page,
}) => {
  const data = fixture();
  data.project.fixedBlur = 6;
  data.project.global = {
    strength: 0.65,
    timeScale: 1.7,
    loopSync: true,
    loopLength: 1.5,
    inertia: 0.75,
    overlay: 0.28,
    overlayMode: "effective",
    dimOthers: true,
    bg: "solid",
    bgColor: "#234567",
    pixelArt: true,
    lookMode: "auto",
    lookCenter: [0.25, 0.35],
    lookRange: 16,
    maxOffset: 4,
  };
  data.layers[0].reverse = true;
  await prepare(page);
  await open(page, data.project);
  await expect(page.getByLabel("同步循环", { exact: true })).toBeChecked();
  await expect(
    page.getByLabel("移动惯性（Godot）", { exact: true }),
  ).toHaveValue("0.75");
  const saved = JSON.parse(
    (await download(page, "保存项目")).toString(),
  ) as WiggleProject;
  expect(saved.global).toEqual(data.project.global);
  expect(saved.layers[0].reverse).toBe(true);
  expect(saved.fixedBlur).toBe(6);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<unknown>((resolve, reject) => {
            const request = indexedDB.open("oyasumi-local-files", 1);
            request.onupgradeneeded = () =>
              request.result.createObjectStore("files");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const read = db
                .transaction("files", "readonly")
                .objectStore("files")
                .get("wiggle-autosave");
              read.onsuccess = () => {
                resolve({
                  global: read.result?.global,
                  fixedBlur: read.result?.fixedBlur,
                });
                db.close();
              };
              read.onerror = () => {
                reject(read.error);
                db.close();
              };
            };
          }),
      ),
    )
    .toEqual({ global: data.project.global, fixedBlur: 6 });
  await page.evaluate((settings) => {
    localStorage.setItem("oy-wiggle-global", JSON.stringify(settings));
    localStorage.setItem("oy-wiggle-fixed-blur", "0");
  }, defaultMotionSettings);
  await page.reload();
  await expect(page.getByLabel("同步循环", { exact: true })).not.toBeChecked();
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "0",
  );
  await page.getByRole("button", { name: "恢复自动保存", exact: true }).click();
  await expect(page.getByLabel("时间倍率", { exact: true })).toHaveValue("1.7");
  await expect(
    page.getByLabel("移动惯性（Godot）", { exact: true }),
  ).toHaveValue("0.75");
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "6",
  );
  await expect(page.getByLabel("视线模式", { exact: true })).toHaveValue(
    "auto",
  );
  await expect(page.getByLabel("视线中心 X", { exact: true })).toHaveValue(
    "25",
  );
  await expect(page.getByLabel("视线作用距离", { exact: true })).toHaveValue(
    "16",
  );
  await expect(page.getByLabel("物理位移上限", { exact: true })).toHaveValue(
    "4",
  );
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "width",
    "64",
  );
  const inertiaFiles = unzipSync(await download(page, "Godot 4 ZIP"));
  expect(strFromU8(inertiaFiles["oyasumi_wiggle/controller.gd"])).toContain(
    "inertia_strength := 0.75",
  );
  expect(
    JSON.parse(strFromU8(inertiaFiles["oyasumi_wiggle/params.json"])).global
      .inertia,
  ).toBe(0.75);
  const invalid = structuredClone(saved);
  invalid.global!.timeScale = -1;
  await open(page, invalid);
  await expect(page.locator(".status-message")).toContainText("不是有效");
  expect(
    JSON.parse((await download(page, "保存项目")).toString()).global,
  ).toEqual(data.project.global);
  const legacy = structuredClone(saved);
  delete legacy.global;
  delete legacy.fixedBlur;
  legacy.layers.forEach((layer) => {
    delete layer.reverse;
  });
  await open(page, legacy);
  await expect(page.getByLabel("全局强度", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("时间倍率", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("同步循环", { exact: true })).not.toBeChecked();
  await expect(page.getByLabel("反向播放", { exact: true })).not.toBeChecked();
  await expect(page.getByLabel("视线模式", { exact: true })).toHaveValue(
    "mouse",
  );
  await expect(
    page.getByLabel("限制物理位移", { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByLabel("移动惯性（Godot）", { exact: true }),
  ).toHaveValue("1");
  await expect(page.getByLabel("固定区域羽化", { exact: true })).toHaveValue(
    "0",
  );
});

test("all purpose presets remain editable and preserve manual geometry while their real CPU frames and Godot recipes agree", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      return type === "webgl2"
        ? null
        : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  const data = fixture();
  data.project.fixedBlur = 6;
  await prepare(page);
  await open(page, data.project);
  await expect(page.getByLabel("用途预设", { exact: true })).toHaveValue(
    "custom",
  );
  for (const preset of motionPresets) {
    await page
      .getByLabel("用途预设", { exact: true })
      .selectOption(preset.label);
    await expect(page.getByLabel("运动模式", { exact: true })).toHaveValue(
      preset.settings.pattern,
    );
  }
  await page.getByLabel("用途预设", { exact: true }).selectOption("呼吸");
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  const saved = JSON.parse(
    (await download(page, "保存项目")).toString(),
  ) as WiggleProject;
  expect(saved.layers[0]).toMatchObject({
    ...motionPresets.find(({ label }) => label === "呼吸")!.settings,
    pivot: data.layers[0].pivot,
    root: data.layers[0].root,
    phase: data.layers[0].phase,
  });
  const expected = new Uint8ClampedArray(data.source.length);
  renderMotion(
    data.source,
    bakeMotionMasks(
      data.masks,
      saved.layers,
      data.width,
      data.height,
      data.fixed,
      6,
    ),
    saved.layers,
    data.width,
    data.height,
    0,
    expected,
  );
  expect(expected).not.toEqual(data.source);
  await expect
    .poll(async () =>
      Buffer.from(await pixels(page)).equals(Buffer.from(expected)),
    )
    .toBe(true);
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  const sequence = unzipSync(await download(page, "PNG 序列 ZIP"));
  expect(decode(sequence["frame-0001.png"])).toEqual(new Uint8Array(expected));
  const files = unzipSync(await download(page, "Godot 4 ZIP"));
  expect(
    JSON.parse(strFromU8(files["oyasumi_wiggle/params.json"])).layers,
  ).toEqual(saved.layers);
  await page.getByLabel("振幅", { exact: true }).press("ArrowRight");
  await expect(page.getByLabel("用途预设", { exact: true })).toHaveValue(
    "custom",
  );
  await open(page, saved);
  await expect(page.getByLabel("用途预设", { exact: true })).toHaveValue(
    "呼吸",
  );
});
