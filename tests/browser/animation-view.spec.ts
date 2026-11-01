import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import UPNG from "upng-js";
import { unzipSync } from "fflate";
import type { WiggleProject } from "../../src/lib/animation";

const width = 32,
  height = 24;
function png(rgba: Uint8Array) {
  return Buffer.from(UPNG.encode([rgba.slice().buffer], width, height, 0));
}
function decoded(bytes: Uint8Array) {
  return new Uint8Array(
    UPNG.toRGBA8(UPNG.decode(Uint8Array.from(bytes).buffer))[0],
  );
}
async function downloaded(page: Page, name: string, keepViewport = false) {
  const pending = page.waitForEvent("download");
  const button = page.getByRole("button", { name, exact: true });
  if (keepViewport)
    await button.evaluate((element) => (element as HTMLButtonElement).click());
  else await button.click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}
async function saved(page: Page, keepViewport = false) {
  return JSON.parse(
    (await downloaded(page, "保存项目", keepViewport)).toString(),
  ) as WiggleProject;
}
function mask(url: string) {
  const rgba = decoded(Buffer.from(url.split(",")[1], "base64"));
  return Array.from({ length: width * height }, (_, pixel) => rgba[pixel * 4]);
}
async function prepare(page: Page) {
  const source = new Uint8Array(width * height * 4);
  const empty = new Uint8Array(source.length);
  for (let i = 0; i < width * height; i++) {
    source.set([(i % width) * 7, Math.floor(i / width) * 9, 120, 255], i * 4);
    empty[i * 4 + 3] = 255;
  }
  const project: WiggleProject = {
    version: 1,
    image: `data:image/png;base64,${png(source).toString("base64")}`,
    masks: Array.from(
      { length: 9 },
      () => `data:image/png;base64,${png(empty).toString("base64")}`,
    ),
    layers: Array.from({ length: 9 }, (_, i) => ({
      pattern: i === 0 ? "Sway" : "Still",
      amplitude: i === 0 ? 8 : 0,
      speed: 1,
      direction: 0,
      phase: 0.2,
    })),
  };
  await page.goto("/tools/yurashie");
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.getByLabel("显示彩色蒙版", { exact: true }).uncheck();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "view.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".status-message")).toHaveText("项目已恢复。");
  await page
    .getByRole("button", { name: "重置时间与物理", exact: true })
    .click();
  for (const label of ["画笔半径", "画笔硬度"])
    await page.getByLabel(label, { exact: true }).evaluate(
      (element, value) => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(element, String(value));
        element.dispatchEvent(new Event("input", { bubbles: true }));
      },
      label === "画笔半径" ? 1 : 100,
    );
  return source;
}

test("pan and pointer-centered zoom keep exported pixels unchanged and brush coordinates accurate inside the clipped viewport", async ({
  page,
}) => {
  await prepare(page);
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  const before = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  const canvas = page.locator(".animation-stage canvas");
  await page.getByRole("button", { name: "放大预览", exact: true }).click();
  await page.getByRole("button", { name: "平移视图", exact: true }).click();
  await page.locator(".animation-stage").scrollIntoViewIfNeeded();
  let box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    box.x + box.width / 2 + 40,
    box.y + box.height / 2 + 20,
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await canvas.boundingBox())!.x)
    .toBeCloseTo(box.x + 40, 1);
  expect(mask((await saved(page)).masks[0]).every((value) => value === 0)).toBe(
    true,
  );
  await page.locator(".animation-stage").scrollIntoViewIfNeeded();
  box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -300);
  await expect
    .poll(async () => (await canvas.boundingBox())!.width)
    .toBeGreaterThan(box.width);
  const after = unzipSync(await downloaded(page, "PNG 序列 ZIP"));
  expect(decoded(after["frame-0001.png"])).toEqual(
    decoded(before["frame-0001.png"]),
  );
  await expect(canvas).toHaveAttribute("width", String(width));
  await expect(canvas).toHaveAttribute("height", String(height));
  await page.getByRole("button", { name: "平移视图", exact: true }).click();
  await page.locator(".animation-stage").scrollIntoViewIfNeeded();
  box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const edited = mask((await saved(page)).masks[0]);
  expect(edited[12 * width + 16]).toBe(255);
  expect(edited[12 * width + 18]).toBe(0);
  await page.getByRole("button", { name: "适应视图", exact: true }).click();
  await expect(canvas).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  expect(mask((await saved(page)).masks[0])).toEqual(edited);
});

test("trusted two-finger navigation rolls back an already-started touch stroke without polluting mask history; single taps still paint", async ({
  page,
}) => {
  await prepare(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  const canvas = page.locator(".animation-stage canvas");
  await page.locator(".animation-stage").scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 0 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x + 15, y, id: 0 }],
  });
  expect(
    mask((await saved(page, true)).masks[0]).some((value) => value > 0),
  ).toBe(true);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: x + 15, y, id: 0 },
      { x: x + 60, y, id: 1 },
    ],
  });
  expect(
    mask((await saved(page, true)).masks[0]).every((value) => value === 0),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: x - 30, y: y + 20, id: 0 },
      { x: x + 100, y: y + 20, id: 1 },
    ],
  });
  await expect
    .poll(async () => (await canvas.boundingBox())!.width)
    .toBeGreaterThan(box.width * 2);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  expect(mask((await saved(page)).masks[0]).every((value) => value === 0)).toBe(
    true,
  );
  await page.locator(".animation-stage").scrollIntoViewIfNeeded();
  const zoomed = (await canvas.boundingBox())!;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      {
        x: zoomed.x + zoomed.width / 2,
        y: zoomed.y + zoomed.height / 2,
        id: 2,
      },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  expect(mask((await saved(page)).masks[0])[12 * width + 16]).toBe(255);
  await page.getByRole("button", { name: "撤销蒙版", exact: true }).click();
  expect(mask((await saved(page)).masks[0]).every((value) => value === 0)).toBe(
    true,
  );
  await expect(
    page.getByRole("button", { name: "撤销蒙版", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await cdp.detach();
});
