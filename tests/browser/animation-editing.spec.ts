import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import UPNG from "upng-js";
import { unzipSync } from "fflate";
import {
  defaultMotionSettings,
  type WiggleProject,
} from "../../src/lib/animation";
import { maskColors } from "../../src/lib/animation-gpu";
import {
  bakeMotionMasks,
  packMotionMasks,
} from "../../src/lib/animation-masks";

const width = 48,
  height = 32;
function png(bytes: Uint8Array | Uint8ClampedArray, w = width, h = height) {
  return Buffer.from(UPNG.encode([bytes.slice().buffer], w, h, 0));
}
function rgbaMask(mask: Uint8ClampedArray) {
  const rgba = new Uint8Array(width * height * 4);
  mask.forEach((value, pixel) => rgba.set([value, 0, 0, 255], pixel * 4));
  return rgba;
}
function decode(bytes: Uint8Array) {
  return new Uint8Array(
    UPNG.toRGBA8(UPNG.decode(Uint8Array.from(bytes).buffer))[0],
  );
}
function weights(url: string) {
  const rgba = decode(Buffer.from(url.split(",")[1], "base64"));
  return Uint8ClampedArray.from(
    { length: width * height },
    (_, i) => rgba[i * 4],
  );
}
async function downloaded(page: Page, label: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}
async function saved(page: Page) {
  return JSON.parse(
    (await downloaded(page, "保存项目")).toString(),
  ) as WiggleProject;
}
async function slider(page: Page, label: string, value: number | string) {
  await page.getByLabel(label, { exact: true }).evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, String(value));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}
async function start(page: Page) {
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 4; y < height; y++)
    for (let x = 0; x < width; x++)
      source.set([x * 5, y * 7, 120, 255], (y * width + x) * 4);
  const empty = `data:image/png;base64,${png(rgbaMask(new Uint8ClampedArray(width * height))).toString("base64")}`;
  const project: WiggleProject = {
    version: 1,
    image: `data:image/png;base64,${png(source).toString("base64")}`,
    masks: Array.from({ length: 9 }, () => empty),
    fixedMask: empty,
    layers: Array.from({ length: 9 }, (_, i) => ({
      pattern: i === 0 ? "Sway" : "Still",
      amplitude: i === 0 ? 8 : 0,
      speed: 1,
      direction: 0,
      phase: 0.25,
      blur: 0,
    })),
  };
  await page.goto("/tools/yurashie");
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.getByLabel("显示彩色蒙版", { exact: true }).uncheck();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "mask-editing.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  return source;
}
async function stroke(page: Page, points: [number, number][]) {
  const canvas = page.locator(".animation-stage canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(
    box.x + (points[0][0] / width) * box.width,
    box.y + (points[0][1] / height) * box.height,
  );
  await page.mouse.down();
  for (const [x, y] of points.slice(1))
    await page.mouse.move(
      box.x + (x / width) * box.width,
      box.y + (y / height) * box.height,
    );
  await page.mouse.up();
}

test("animation exports composite transparent, white, black and custom backgrounds at 75% scale with 15/60 fps, including real scaled video", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  for (let y = 8; y < 12; y++)
    for (let x = 8; x < 12; x++)
      source.set([180, 90, 40, 128], (y * width + x) * 4);
  const project = await saved(page);
  project.image = `data:image/png;base64,${png(source).toString("base64")}`;
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "alpha-background.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  await page.getByLabel("图片导出比例", { exact: true }).selectOption("0.75");
  await page.getByLabel("导出帧率", { exact: true }).selectOption("15");
  const transparent = UPNG.decode(
    Uint8Array.from(await downloaded(page, "APNG")).buffer,
  );
  expect([transparent.width, transparent.height]).toEqual([36, 24]);
  expect(transparent.frames).toHaveLength(30);
  expect(transparent.frames.reduce((sum, frame) => sum + frame.delay, 0)).toBe(
    2000,
  );
  const base = new Uint8Array(UPNG.toRGBA8(transparent)[0]);
  expect([...base.slice(0, 4)]).toEqual([0, 0, 0, 0]);
  const translucent = (7 * 36 + 7) * 4;
  const alpha = base[translucent + 3] / 255;
  expect(alpha).toBeGreaterThan(0.4);
  expect(alpha).toBeLessThan(0.6);
  await slider(page, "导出背景颜色", "#234567");
  for (const [background, rgb] of [
    ["white", [255, 255, 255]],
    ["black", [0, 0, 0]],
    ["custom", [35, 69, 103]],
  ] as const) {
    await page
      .getByLabel("图片与视频导出背景", { exact: true })
      .selectOption(background);
    const frames = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
    expect(Object.keys(frames)).toHaveLength(30);
    for (const name of ["frame-0001.png", "frame-0030.png"]) {
      const image = UPNG.decode(Uint8Array.from(frames[name]).buffer);
      expect([image.width, image.height]).toEqual([36, 24]);
      const pixels = new Uint8Array(UPNG.toRGBA8(image)[0]);
      expect([...pixels.slice(0, 4)]).toEqual([...rgb, 255]);
      for (let channel = 0; channel < 3; channel++)
        expect(
          Math.abs(
            pixels[translucent + channel] -
              Math.round(
                base[translucent + channel] * alpha +
                  rgb[channel] * (1 - alpha),
              ),
          ),
        ).toBeLessThanOrEqual(2);
      expect(pixels[translucent + 3]).toBe(255);
      const opaque = (10 * 36 + 10) * 4;
      expect([...pixels.slice(opaque, opaque + 4)]).toEqual([
        ...base.slice(opaque, opaque + 4),
      ]);
    }
  }
  await page.getByLabel("导出帧率", { exact: true }).selectOption("60");
  const custom = UPNG.decode(
    Uint8Array.from(await downloaded(page, "APNG")).buffer,
  );
  expect(custom.frames).toHaveLength(120);
  expect(custom.frames.reduce((sum, frame) => sum + frame.delay, 0)).toBe(2000);
  expect([...new Uint8Array(UPNG.toRGBA8(custom)[119]).slice(0, 4)]).toEqual([
    35, 69, 103, 255,
  ]);
  const sheet = UPNG.decode(
    Uint8Array.from(await downloaded(page, "12 帧 PNG 精灵图")).buffer,
  );
  expect([sheet.width, sheet.height]).toEqual([144, 72]);
  expect([...new Uint8Array(UPNG.toRGBA8(sheet)[0]).slice(0, 4)]).toEqual([
    35, 69, 103, 255,
  ]);
  const files = unzipSync(await downloaded(page, "Godot 4 ZIP"));
  const original = UPNG.decode(
    Uint8Array.from(files["oyasumi_wiggle/image.png"]).buffer,
  );
  expect([original.width, original.height]).toEqual([width, height]);
  expect([...new Uint8Array(UPNG.toRGBA8(original)[0]).slice(0, 4)]).toEqual([
    0, 0, 0, 0,
  ]);
  const video = await downloaded(page, "录制 WebM · 2 秒");
  const decoded = await page.evaluate(async (base64) => {
    const url = URL.createObjectURL(
      new Blob(
        [Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))],
        { type: "video/webm" },
      ),
    );
    try {
      const video = document.createElement("video");
      video.muted = true;
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error("无法解码已导出的视频。"));
        video.src = url;
        video.load();
      });
      await new Promise<void>((resolve, reject) => {
        video.requestVideoFrameCallback(() => {
          video.pause();
          resolve();
        });
        void video.play().catch(reject);
      });
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(video, 0, 0);
      return {
        width: video.videoWidth,
        height: video.videoHeight,
        rgba: Array.from(ctx.getImageData(0, 0, 1, 1).data),
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, video.toString("base64"));
  expect([decoded.width, decoded.height]).toEqual([36, 24]);
  for (const [channel, value] of [35, 69, 103].entries())
    expect(Math.abs(decoded.rgba[channel] - value)).toBeLessThanOrEqual(12);
  expect(decoded.rgba[3]).toBe(255);
});

test("full continuous spin exports a true quarter-turn around the pixel-space pivot, reverses and survives project/Godot export", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  await page.getByLabel("运动模式", { exact: true }).selectOption("Spin");
  await slider(page, "振幅", 0);
  await page.getByRole("button", { name: "涂满整个画布", exact: true }).click();
  const project = await saved(page);
  expect(project.layers[0]).toMatchObject({
    pattern: "Spin",
    amplitude: 0,
    phase: 0.25,
  });
  const point = (16 * width + 30) * 4;
  const clockwise = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect([...decode(clockwise["frame-0001.png"]).slice(0, 4)]).toEqual([
    0, 0, 0, 0,
  ]);
  expect([
    ...decode(clockwise["frame-0001.png"]).slice(point, point + 4),
  ]).toEqual([...source.slice((10 * width + 24) * 4, (10 * width + 25) * 4)]);
  await page.getByLabel("反向播放", { exact: true }).check();
  const reverse = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect([
    ...decode(reverse["frame-0001.png"]).slice(point, point + 4),
  ]).toEqual([...decode(clockwise["frame-0001.png"]).slice(point, point + 4)]);
  expect([
    ...decode(reverse["frame-0013.png"]).slice(point, point + 4),
  ]).toEqual([...source.slice((13 * width + 29) * 4, (13 * width + 30) * 4)]);
  const files = unzipSync(await downloaded(page, "Godot 4 ZIP"));
  expect(Buffer.from(files["oyasumi_wiggle/motion.tres"]).toString()).toContain(
    "shader_parameter/patterns = PackedInt32Array(20",
  );
  expect(
    JSON.parse(Buffer.from(files["oyasumi_wiggle/params.json"]).toString())
      .layers[0],
  ).toMatchObject({ pattern: "Spin", amplitude: 0, reverse: true });
  await page.reload();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "spin.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  await expect(page.getByLabel("运动模式", { exact: true })).toHaveValue(
    "Spin",
  );
  await expect(page.getByLabel("反向播放", { exact: true })).not.toBeChecked();
  const restored = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decode(restored["frame-0001.png"])).toEqual(
    decode(clockwise["frame-0001.png"]),
  );
});

test("mouse gaze uses the edited pixel center and radius, off stops it, and automatic gaze reaches real loop frames, projects and Godot", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  await page.getByLabel("运动模式", { exact: true }).selectOption("Still");
  await slider(page, "振幅", 0);
  await slider(page, "视线跟踪", 10);
  await slider(page, "视线中心 X", 25);
  await slider(page, "视线中心 Y", 50);
  await slider(page, "视线作用距离", 8);
  await page.getByRole("button", { name: "涂满整个画布", exact: true }).click();
  const canvas = page.locator(".animation-stage canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(
    box.x + (16 / width) * box.width,
    box.y + (16 / height) * box.height,
  );
  const point = (16 * width + 30) * 4;
  const pixels = () =>
    canvas.evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      return Array.from(
        canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
          .data,
      );
    });
  await expect
    .poll(async () => (await pixels()).slice(point, point + 4))
    .toEqual([...source.slice((16 * width + 25) * 4, (16 * width + 26) * 4)]);
  await page.getByLabel("视线模式", { exact: true }).selectOption("off");
  await expect.poll(pixels).toEqual([...source]);
  await page.getByLabel("同步循环", { exact: true }).check();
  await page.getByLabel("视线模式", { exact: true }).selectOption("auto");
  const project = await saved(page);
  expect(project.global).toMatchObject({
    lookMode: "auto",
    lookCenter: [0.25, 0.5],
    lookRange: 8,
    loopSync: true,
  });
  const frames = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(Object.keys(frames)).toHaveLength(24);
  expect(decode(frames["frame-0001.png"])).toEqual(new Uint8Array(source));
  expect([...decode(frames["frame-0007.png"]).slice(point, point + 4)]).toEqual(
    [...source.slice((14 * width + 25) * 4, (14 * width + 26) * 4)],
  );
  const files = unzipSync(await downloaded(page, "Godot 4 ZIP"));
  const controller = Buffer.from(
    files["oyasumi_wiggle/controller.gd"],
  ).toString();
  expect(controller).toContain('var look_mode := "auto"');
  expect(controller).toContain("var gaze_center := Vector2(0.25, 0.5)");
  expect(controller).toContain("var gaze_range: float = 8");
  await page.reload();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "gaze.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  await expect(page.getByLabel("视线模式", { exact: true })).toHaveValue(
    "auto",
  );
  await expect(page.getByLabel("视线中心 X", { exact: true })).toHaveValue(
    "25",
  );
  await expect(page.getByLabel("视线作用距离", { exact: true })).toHaveValue(
    "8",
  );
  const restored = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decode(restored["frame-0007.png"])).toEqual(
    decode(frames["frame-0007.png"]),
  );
});

test("native editor shortcuts switch tools, toggle playback/masks and open/save real files without hijacking typed text", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const canvas = page.locator(".animation-stage canvas");
  await canvas.focus();
  for (const [key, label] of [
    ["b", "涂抹"],
    ["e", "擦除"],
    ["l", "套索"],
    ["g", "颜色填充"],
    ["d", "线性渐变"],
    ["v", "设置支点"],
    ["t", "拖动物理"],
  ]) {
    await page.keyboard.press(key);
    await expect(
      page.getByRole("button", { name: label, exact: true }),
    ).toHaveClass(/active|primary/);
  }
  await page.keyboard.press("m");
  await expect(page.getByLabel("显示彩色蒙版", { exact: true })).toBeChecked();
  await page.keyboard.press("m");
  await expect(
    page.getByLabel("显示彩色蒙版", { exact: true }),
  ).not.toBeChecked();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "播放", exact: true }),
  ).toBeVisible();
  await page.getByLabel("区域名称", { exact: true }).pressSequentially("bg");
  await expect(
    page.getByRole("button", { name: "拖动物理", exact: true }),
  ).toHaveClass(/primary/);
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  const file = await pending;
  const project = JSON.parse(
    await readFile((await file.path())!, "utf8"),
  ) as WiggleProject;
  expect(project.layers[0].name).toBe("bg");
  expect(
    project.masks.map(weights).every((mask) => mask.every((value) => !value)),
  ).toBe(true);
  const choosing = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+o");
  const chooser = await choosing;
  const bytes = new Uint8Array(16 * 12 * 4);
  for (let i = 0; i < 16 * 12; i++) bytes.set([4, 44, 88, 255], i * 4);
  await chooser.setFiles({
    name: "shortcut.png",
    mimeType: "image/png",
    buffer: png(bytes, 16, 12),
  });
  await expect(page.locator(".status-message")).toContainText("图片已加载");
  await expect(canvas).toHaveAttribute("width", "16");
  await expect(canvas).toHaveAttribute("height", "12");
  expect(
    decode(Buffer.from((await saved(page)).image.split(",")[1], "base64")),
  ).toEqual(bytes);
});

test("dragging the gaze center edits only its coordinates, excludes guides from exports and rolls back unfinished two-finger edits before autosave", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  const original = await saved(page);
  await page
    .getByRole("button", { name: "在画布上定位视线中心", exact: true })
    .click();
  await stroke(page, [
    [12, 8],
    [24, 16],
  ]);
  await expect(page.getByLabel("视线中心 X", { exact: true })).toHaveValue(
    "50",
  );
  await expect(page.getByLabel("视线中心 Y", { exact: true })).toHaveValue(
    "50",
  );
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
  const centered = await saved(page);
  expect(centered.masks.map(weights)).toEqual(original.masks.map(weights));
  const frames = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decode(frames["frame-0001.png"])).toEqual(new Uint8Array(source));
  const autoCenter = () =>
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
              resolve(read.result?.global?.lookCenter);
              db.close();
            };
            read.onerror = () => {
              reject(read.error);
              db.close();
            };
          };
        }),
    );
  await expect.poll(autoCenter).toEqual(centered.global!.lookCenter);
  const canvas = page.locator(".animation-stage canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const touch = (x: number, y: number, id: number) => ({
    x: box.x + (x / width) * box.width,
    y: box.y + (y / height) * box.height,
    id,
    radiusX: 1,
    radiusY: 1,
    force: 1,
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [touch(8, 8, 1)],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [touch(12, 12, 1)],
  });
  await expect(page.getByLabel("视线中心 X", { exact: true })).toHaveValue(
    "25",
  );
  await page.waitForTimeout(2200);
  expect(await autoCenter()).toEqual(centered.global!.lookCenter);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [touch(12, 12, 1), touch(30, 20, 2)],
  });
  await expect(page.getByLabel("视线中心 X", { exact: true })).toHaveValue(
    "50",
  );
  await expect(page.getByLabel("视线中心 Y", { exact: true })).toHaveValue(
    "50",
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
  const restored = await saved(page);
  expect(restored.global!.lookCenter).toEqual(centered.global!.lookCenter);
  expect(restored.masks.map(weights)).toEqual(original.masks.map(weights));
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
});

test("physical displacement limits clamp real diagonal dragging, zero clears movement, and project/legacy exports retain their behavior", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  await page.getByLabel("运动模式", { exact: true }).selectOption("Still");
  await slider(page, "振幅", 0);
  await slider(page, "物理强度", 1);
  await page.getByRole("button", { name: "涂满整个画布", exact: true }).click();
  await slider(page, "物理位移上限", 4);
  await expect(page.getByLabel("限制物理位移", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "拖动物理", exact: true }).click();
  const canvas = page.locator(".animation-stage canvas");
  const pixels = () =>
    canvas.evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      return Array.from(
        canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
          .data,
      );
    });
  const dragTo = async () => {
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(
      box.x + (box.width * 16) / width,
      box.y + (box.height * 12) / height,
    );
    await page.mouse.down();
    await page.mouse.move(
      box.x + (box.width * 40) / width,
      box.y + (box.height * 30) / height,
    );
  };
  const point = (24 * width + 32) * 4;
  await dragTo();
  await expect
    .poll(async () => (await pixels()).slice(point, point + 4))
    .toEqual([...source.slice((22 * width + 29) * 4, (22 * width + 30) * 4)]);
  await slider(page, "物理位移上限", 0);
  await expect.poll(pixels).toEqual([...source]);
  await page.mouse.up();
  await slider(page, "物理位移上限", 4);
  const project = await saved(page);
  expect(project.global!.maxOffset).toBe(4);
  const files = unzipSync(await downloaded(page, "Godot 4 ZIP"));
  const controller = Buffer.from(
    files["oyasumi_wiggle/controller.gd"],
  ).toString();
  expect(controller).toContain("var limit_offsets := true");
  expect(controller).toContain("var max_offset: float = 4");
  const frames = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decode(frames["frame-0001.png"])).toEqual(new Uint8Array(source));
  await page.reload();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "bounded.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  await expect(page.getByLabel("物理位移上限", { exact: true })).toHaveValue(
    "4",
  );
  await expect(page.getByLabel("限制物理位移", { exact: true })).toBeChecked();
  const legacy = structuredClone(project);
  delete legacy.global!.maxOffset;
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "legacy-unbounded.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacy)),
  });
  await expect(
    page.getByLabel("限制物理位移", { exact: true }),
  ).not.toBeChecked();
  await page.getByLabel("显示彩色蒙版", { exact: true }).uncheck();
  await page.getByRole("button", { name: "拖动物理", exact: true }).click();
  await dragTo();
  await expect
    .poll(async () => (await pixels()).slice(point, point + 4))
    .toEqual([...source.slice((6 * width + 8) * 4, (6 * width + 9) * 4)]);
  await page.mouse.up();
});

for (const cpu of [false, true])
  test(`${cpu ? "CPU" : "WebGL2"} preview settings display raw and effective weights without changing exported pixels and survive project restoration`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    if (cpu)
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
    const source = await start(page);
    const project = await saved(page);
    const raw = project.masks.map(weights);
    raw[0][16 * width + 16] = 255;
    raw[1][16 * width + 32] = 255;
    project.masks = raw.map(
      (mask) =>
        `data:image/png;base64,${png(rgbaMask(mask)).toString("base64")}`,
    );
    project.layers[0].blur = 4;
    project.layers[0].outward = true;
    project.layers[1].parent = 0;
    project.global = { ...defaultMotionSettings, strength: 0 };
    await page.locator('input[type="file"][accept=".json"]').setInputFiles({
      name: "preview.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(project)),
    });
    await expect(page.getByLabel("全局强度", { exact: true })).toHaveValue("0");
    const canvas = page.locator(".animation-stage canvas");
    await expect(canvas).toHaveAttribute(
      "data-renderer",
      cpu ? "cpu" : "webgl2",
    );
    const pixels = () =>
      canvas.evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        return Array.from(
          canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height).data,
        );
      });
    await page.getByLabel("显示彩色蒙版", { exact: true }).check();
    await slider(page, "蒙版显示浓度", 0);
    await expect.poll(pixels).toEqual([...source]);
    await slider(page, "蒙版显示浓度", 50);
    const other = (16 * width + 32) * 4;
    await expect
      .poll(async () => {
        const actual = (await pixels()).slice(other, other + 3);
        return actual.every(
          (value, channel) =>
            Math.abs(
              value -
                Math.round(
                  source[other + channel] * 0.5 + maskColors[1][channel] * 0.5,
                ),
            ) <= 1,
        );
      })
      .toBe(true);
    await page.getByLabel("淡化其他区域蒙版", { exact: true }).check();
    await expect
      .poll(async () => {
        const actual = (await pixels()).slice(other, other + 3);
        return actual.every(
          (value, channel) =>
            Math.abs(
              value -
                Math.round(
                  source[other + channel] * 0.9 + maskColors[1][channel] * 0.1,
                ),
            ) <= 1,
        );
      })
      .toBe(true);
    const neighbor = (16 * width + 17) * 4;
    expect((await pixels()).slice(neighbor, neighbor + 4)).toEqual(
      [...source].slice(neighbor, neighbor + 4),
    );
    await page
      .getByLabel("蒙版显示方式", { exact: true })
      .selectOption("effective");
    await expect
      .poll(async () => (await pixels()).slice(neighbor, neighbor + 3))
      .not.toEqual([...source].slice(neighbor, neighbor + 3));
    await page.getByLabel("预览背景", { exact: true }).selectOption("checker");
    await expect(canvas).toHaveCSS("background-image", /conic-gradient/);
    await page.getByLabel("预览背景", { exact: true }).selectOption("solid");
    await slider(page, "预览背景颜色", "#123456");
    await page
      .getByLabel("像素画显示（禁用视图插值）", { exact: true })
      .check();
    await expect(canvas).toHaveCSS("background-color", "rgb(18, 52, 86)");
    await expect(canvas).toHaveCSS("image-rendering", "pixelated");
    const edited = await saved(page);
    expect(edited.global).toMatchObject({
      overlay: 0.5,
      overlayMode: "effective",
      dimOthers: true,
      bg: "solid",
      bgColor: "#123456",
      pixelArt: true,
    });
    expect(edited.masks.map(weights)).toEqual(raw);
    const frames = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
    expect(decode(frames["frame-0001.png"])).toEqual(new Uint8Array(source));
    expect(decode(frames["frame-0012.png"])).toEqual(new Uint8Array(source));
    await page.reload();
    await page.locator('input[type="file"][accept=".json"]').setInputFiles({
      name: "restored-preview.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(edited)),
    });
    await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
    await expect(page.getByLabel("蒙版显示浓度", { exact: true })).toHaveValue(
      "50",
    );
    await expect(page.getByLabel("蒙版显示方式", { exact: true })).toHaveValue(
      "effective",
    );
    await expect(
      page.getByLabel("淡化其他区域蒙版", { exact: true }),
    ).toBeChecked();
    await expect(canvas).toHaveCSS("background-color", "rgb(18, 52, 86)");
    await expect(canvas).toHaveCSS("image-rendering", "pixelated");
    expect((await saved(page)).global).toEqual(edited.global);
    await page.locator('input[type="file"][accept=".json"]').setInputFiles({
      name: "invalid-preview.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          ...edited,
          global: { ...edited.global, overlay: 1.1 },
        }),
      ),
    });
    await expect(page.locator(".status-message")).toContainText("不是有效");
    await expect(
      page.getByRole("button", { name: "保存项目", exact: true }),
    ).toBeEnabled();
    expect((await saved(page)).global).toEqual(edited.global);
  });

test("softness, opacity, real pen pressure and overlapping brush strokes edit actual weights with one-step undo/redo", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  await slider(page, "画笔半径", 4);
  await slider(page, "画笔硬度", 100);
  await slider(page, "画笔浓度", 50);
  await stroke(page, [
    [16, 16],
    [24, 16],
    [30, 16],
  ]);
  const first = weights((await saved(page)).masks[0]);
  expect(first[16 * width + 24]).toBe(128);
  expect(first[16 * width + 29]).toBe(128);
  await page.getByRole("button", { name: "撤销蒙版", exact: true }).click();
  expect(
    weights((await saved(page)).masks[0]).every((value) => value === 0),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "重做蒙版", exact: true }).click();
  expect(weights((await saved(page)).masks[0])).toEqual(first);
  await page.locator(".animation-stage canvas").focus();
  await page.keyboard.press("Control+z");
  expect(
    weights((await saved(page)).masks[0]).every((value) => value === 0),
  ).toBe(true);
  await page.locator(".animation-stage canvas").focus();
  await page.keyboard.press("Control+Shift+z");
  expect(weights((await saved(page)).masks[0])).toEqual(first);
  await page.getByRole("button", { name: "清空当前蒙版", exact: true }).click();
  await slider(page, "画笔硬度", 0);
  await slider(page, "画笔浓度", 100);
  await stroke(page, [[24, 16]]);
  const soft = weights((await saved(page)).masks[0]);
  expect(soft[16 * width + 24]).toBe(255);
  expect(soft[16 * width + 27]).toBeGreaterThanOrEqual(63);
  expect(soft[16 * width + 27]).toBeLessThanOrEqual(65);
  expect(soft[16 * width + 29]).toBe(0);
  await slider(page, "画笔硬度", 100);
  const cdp = await page.context().newCDPSession(page);
  const pen = async () => {
    const canvas = page.locator(".animation-stage canvas");
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      pointerType: "pen",
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      buttons: 1,
      clickCount: 1,
      pointerType: "pen",
      force: 0.25,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      buttons: 0,
      clickCount: 1,
      pointerType: "pen",
      force: 0,
    });
  };
  await page.getByRole("button", { name: "清空当前蒙版", exact: true }).click();
  await pen();
  expect(weights((await saved(page)).masks[0])[16 * width + 24]).toBe(64);
  await page.getByLabel("使用笔压（仅手写笔）", { exact: true }).uncheck();
  await pen();
  expect(weights((await saved(page)).masks[0])[16 * width + 24]).toBe(255);
  await page.getByLabel("叠加其他运动区域", { exact: true }).check();
  await page.getByRole("button", { name: "运动区域 2", exact: true }).click();
  await stroke(page, [[24, 16]]);
  let project = await saved(page);
  expect(weights(project.masks[0])[16 * width + 24]).toBe(255);
  expect(weights(project.masks[1])[16 * width + 24]).toBe(255);
  await page.getByLabel("叠加其他运动区域", { exact: true }).uncheck();
  await page.getByRole("button", { name: "运动区域 3", exact: true }).click();
  await stroke(page, [[24, 16]]);
  project = await saved(page);
  expect(weights(project.masks[0])[16 * width + 24]).toBe(0);
  expect(weights(project.masks[1])[16 * width + 24]).toBe(0);
  expect(weights(project.masks[2])[16 * width + 24]).toBe(255);
  await cdp.detach();
});

test("bulk masks, red-channel PNG import/export, naming and mute preserve real weights, history and portable frames", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const source = await start(page);
  await page
    .getByRole("button", { name: "涂满非透明像素", exact: true })
    .click();
  let project = await saved(page);
  expect([...weights(project.masks[0])].filter(Boolean)).toHaveLength(
    width * (height - 4),
  );
  await page.getByRole("button", { name: "反转当前蒙版", exact: true }).click();
  expect(
    [...weights((await saved(page)).masks[0])].filter(Boolean),
  ).toHaveLength(width * 4);
  await page.getByRole("button", { name: "撤销蒙版", exact: true }).click();
  await page.getByRole("button", { name: "运动区域 2", exact: true }).click();
  await page.getByRole("button", { name: "涂满整个画布", exact: true }).click();
  await page.getByLabel("叠加其他运动区域", { exact: true }).check();
  await page.getByRole("button", { name: "运动区域 1", exact: true }).click();
  await page
    .getByRole("button", { name: "涂满非透明像素", exact: true })
    .click();
  project = await saved(page);
  expect(weights(project.masks[1]).every((value) => value === 255)).toBe(true);
  await page.getByLabel("蒙版文件对象", { exact: true }).selectOption("fixed");
  await page.getByLabel("导入蒙版 PNG", { exact: true }).setInputFiles({
    name: "pins.png",
    mimeType: "image/png",
    buffer: png(rgbaMask(new Uint8ClampedArray(width * height).fill(73))),
  });
  await expect(page.locator(".status-message")).toContainText("蒙版已导入");
  const pin = decode(await downloaded(page, "导出蒙版 PNG"));
  expect(
    Array.from({ length: width * height }, (_, i) => pin[i * 4]).every(
      (value) => value === 73,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "清空固定区域", exact: true }).click();
  expect(
    weights((await saved(page)).fixedMask!).every((value) => value === 0),
  ).toBe(true);
  await page.getByRole("button", { name: "撤销蒙版", exact: true }).click();
  expect(
    weights((await saved(page)).fixedMask!).every((value) => value === 73),
  ).toBe(true);
  await page.getByLabel("蒙版文件对象", { exact: true }).selectOption("region");
  const gradient = rgbaMask(
    Uint8ClampedArray.from(
      { length: width * height },
      (_, i) => (i % width) * 5,
    ),
  );
  gradient.set([200, 0, 0, 128], 2 * 4);
  await page.getByLabel("导入蒙版 PNG", { exact: true }).setInputFiles({
    name: "gradient.png",
    mimeType: "image/png",
    buffer: png(gradient),
  });
  await expect(page.locator(".status-message")).toContainText("蒙版已导入");
  project = await saved(page);
  expect(weights(project.masks[0])[2]).toBe(100);
  expect(weights(project.masks[0])[10]).toBe(50);
  const imported = weights(project.masks[0]);
  await page.getByLabel("导入蒙版 PNG", { exact: true }).setInputFiles({
    name: "wrong.png",
    mimeType: "image/png",
    buffer: png(new Uint8Array(4 * 4 * 4).fill(255), 4, 4),
  });
  await expect(page.locator(".status-message")).toContainText("原蒙版未更改");
  expect(weights((await saved(page)).masks[0])).toEqual(imported);
  await page.getByLabel("区域名称", { exact: true }).fill("眼睛 <&>");
  await page
    .getByLabel("暂时停止此区域运动（保留蒙版）", { exact: true })
    .check();
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  await expect
    .poll(async () =>
      page.locator(".animation-stage canvas").evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        return Array.from(
          canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height).data,
        );
      }),
    )
    .toEqual([...source]);
  project = await saved(page);
  expect(project.layers[0]).toMatchObject({ name: "眼睛 <&>", muted: true });
  expect(weights(project.masks[0])).toEqual(imported);
  const files = unzipSync(await downloaded(page, "Godot 4 ZIP"));
  const packed = packMotionMasks(
    bakeMotionMasks(
      project.masks.map(weights),
      project.layers,
      width,
      height,
      weights(project.fixedMask!),
    ),
  );
  for (let i = 0; i < 3; i++)
    expect(decode(files[`oyasumi_wiggle/mask-${i + 1}.png`])).toEqual(
      packed[i],
    );
  expect(
    Array.from({ length: width * height }, (_, i) => packed[0][i * 4]).every(
      (value) => value === 0,
    ),
  ).toBe(true);
  await page
    .getByLabel("暂时停止此区域运动（保留蒙版）", { exact: true })
    .uncheck();
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  const sequence = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decode(sequence["frame-0001.png"])).not.toEqual(
    new Uint8Array(source),
  );
  for (let i = 0; i < 13; i++)
    await page
      .getByRole("button", { name: "反转当前蒙版", exact: true })
      .click();
  for (let i = 0; i < 12; i++)
    await page.getByRole("button", { name: "撤销蒙版", exact: true }).click();
  expect(weights((await saved(page)).masks[0])).toEqual(
    Uint8ClampedArray.from(imported, (value) => 255 - value),
  );
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("区域名称", { exact: true })).toHaveValue(
    "眼睛 <&>",
  );
  await page.reload();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "restored.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByLabel("区域名称", { exact: true })).toHaveValue(
    "眼睛 <&>",
  );
  await expect(
    page.getByLabel("暂时停止此区域运动（保留蒙版）", { exact: true }),
  ).toBeChecked();
  expect(weights((await saved(page)).masks[0])).toEqual(imported);
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
});
