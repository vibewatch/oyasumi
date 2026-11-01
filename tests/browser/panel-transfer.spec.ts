import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";
import UPNG from "upng-js";
import { encodeProject } from "../../src/lib/share";

async function setControl(page: Page, label: string, value: string | number) {
  await page.getByLabel(label, { exact: true }).evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, String(value));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}
async function downloadBytes(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const download = await pending;
  return new Uint8Array(await readFile((await download.path())!));
}
function decode(bytes: Uint8Array) {
  const png = UPNG.decode(bytes.slice().buffer);
  return { png, rgba: new Uint8Array(UPNG.toRGBA8(png)[0]) };
}
function greenPixels(rgba: Uint8Array) {
  let count = 0;
  for (let i = 0; i < rgba.length; i += 4)
    if (
      rgba[i] < 40 &&
      rgba[i + 1] > 80 &&
      rgba[i + 2] < 130 &&
      rgba[i + 3] > 230
    )
      count++;
  return count;
}

test("private-font lettering sends exact transparent cropped snapshots across tabs and supports panel editing, replacement and portable exports", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/namegacha");
  await page
    .getByLabel("对白（每行一个画格）", { exact: true })
    .fill("1P\n小星：前一页［中景］\n2P\n小星：不要改对白［特写］");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  const actors = page.locator('.story-canvas g[stroke="#333640"]');
  const beforeActors = await actors.evaluateAll((elements) =>
    elements.map((e) => e.outerHTML),
  );
  const pending = page.waitForEvent("popup");
  await page
    .getByRole("link", { name: "用拟声字工具编辑", exact: true })
    .click();
  const lettering = await pending;
  await lettering.waitForLoadState();
  await expect(lettering.getByLabel("目标画格", { exact: true })).toHaveValue(
    "1-0",
  );
  await expect(lettering.getByLabel("接收拟声字", { exact: true })).toHaveValue(
    "-1",
  );
  await lettering
    .getByLabel("导入本地字体", { exact: true })
    .setInputFiles(
      "node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2",
    );
  await expect(lettering.getByLabel("字体", { exact: true })).toHaveValue(
    "用户拟声字体",
  );
  await lettering.getByLabel("拟声文字", { exact: true }).fill("WOW");
  await lettering
    .getByLabel("字面填充", { exact: true })
    .selectOption("negative");
  await setControl(lettering, "填充", "#008855");
  await setControl(lettering, "反白底色扩张", 15);
  await lettering.getByLabel("启用投影或立体侧面", { exact: true }).check();
  await lettering.getByLabel("启用文字残影", { exact: true }).check();
  await lettering.getByLabel("启用静态抖动", { exact: true }).check();
  const source = decode(await downloadBytes(lettering, "PNG"));
  let left = source.png.width,
    top = source.png.height,
    right = -1,
    bottom = -1;
  for (let i = 0; i < source.rgba.length / 4; i++)
    if (source.rgba[i * 4 + 3]) {
      const x = i % source.png.width,
        y = Math.floor(i / source.png.width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    page.locator(".story-canvas [data-story-lettering]"),
  ).toHaveCount(1);
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "小星：不要改对白",
  );
  await expect(page.getByLabel("已发送拟声文本", { exact: true })).toHaveValue(
    "WOW",
  );
  expect(
    await actors.evaluateAll((elements) => elements.map((e) => e.outerHTML)),
  ).toEqual(beforeActors);
  expect(
    await page.evaluate(() =>
      [...document.fonts].some((font) => font.family === "用户拟声字体"),
    ),
  ).toBe(false);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("oy-storyboard")!),
  );
  const layer = stored.overrides["1-0"].lettering[0];
  expect(layer.options.family).toBe("用户拟声字体");
  expect(JSON.stringify(layer)).not.toContain("fontData");
  const snapshot = decode(
    new Uint8Array(Buffer.from(layer.image.split(",")[1], "base64")),
  );
  expect([snapshot.png.width, snapshot.png.height]).toEqual([
    right - left + 1,
    bottom - top + 1,
  ]);
  const expected = new Uint8Array(snapshot.rgba.length);
  for (let y = 0; y < snapshot.png.height; y++)
    expected.set(
      source.rgba.subarray(
        ((top + y) * source.png.width + left) * 4,
        ((top + y) * source.png.width + right + 1) * 4,
      ),
      y * snapshot.png.width * 4,
    );
  expect(Buffer.from(snapshot.rgba).equals(Buffer.from(expected))).toBe(true);
  const image = page.locator(".story-canvas [data-story-lettering] image");
  await expect(image).toHaveAttribute("href", layer.image);
  const width = Number(await image.getAttribute("width"));
  await setControl(page, "拟声字中心 X", 30);
  await setControl(page, "拟声字中心 Y", 65);
  await setControl(page, "画格拟声字倍率", 0.6);
  expect(Number(await image.getAttribute("width"))).toBeCloseTo(width * 0.6, 5);
  const svg = strFromU8(await downloadBytes(page, "SVG"));
  expect(svg).toContain(layer.image);
  expect(
    greenPixels(decode(await downloadBytes(page, "PNG")).rgba),
  ).toBeGreaterThan(500);
  const project = await downloadBytes(page, "保存项目");
  await lettering.getByLabel("接收拟声字", { exact: true }).selectOption("0");
  await lettering.getByLabel("同时发送拟声文本", { exact: true }).uncheck();
  await lettering.getByLabel("拟声文字", { exact: true }).fill("NEW");
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.getByLabel("已发送拟声文本", { exact: true })).toHaveValue(
    "",
  );
  const replacement = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("oy-storyboard")!).overrides["1-0"]
        .lettering[0],
  );
  expect(replacement.id).toBe(layer.id);
  expect(replacement.image).not.toBe(layer.image);
  expect([replacement.x, replacement.y, replacement.scale]).toEqual([
    0.3, 0.65, 0.6,
  ]);
  await lettering.getByLabel("同时发送拟声文本", { exact: true }).check();
  await lettering.getByLabel("接收拟声字", { exact: true }).selectOption("-1");
  await lettering.getByLabel("拟声文字", { exact: true }).fill("POP");
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    page.locator(".story-canvas [data-story-lettering]"),
  ).toHaveCount(2);
  await page.getByLabel("编辑拟声字", { exact: true }).selectOption("1");
  await page
    .getByRole("button", { name: "删除这个拟声字", exact: true })
    .click();
  await expect(
    page.locator(".story-canvas [data-story-lettering]"),
  ).toHaveCount(1);
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "lettering-story.json",
    mimeType: "application/json",
    buffer: Buffer.from(project),
  });
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("oy-storyboard")!).overrides["1-0"]
            .lettering[0].image,
      ),
    )
    .toBe(layer.image);
  await page.goto("/tools/namegacha?panel=1-0");
  await expect(
    page.locator(".story-canvas [data-story-lettering] image"),
  ).toHaveAttribute("href", layer.image);
  const zip = unzipSync(await downloadBytes(page, "图层 ZIP"));
  expect(strFromU8(zip["合成.svg"])).toContain(layer.image);
  expect(greenPixels(decode(zip["合成.png"]).rgba)).toBeGreaterThan(500);
  const beforeDenied = await page.evaluate(() =>
    localStorage.getItem("oy-storyboard"),
  );
  await lettering.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, "restoreLetteringStorage", {
      value: () => {
        Storage.prototype.setItem = original;
      },
    });
    Storage.prototype.setItem = function (key, value) {
      if (key === "oy-storyboard") throw new Error("测试配额拒绝");
      original.call(this, key, value);
    };
  });
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    lettering.getByText("测试配额拒绝", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("oy-storyboard"))).toBe(
    beforeDenied,
  );
  await lettering.evaluate(() =>
    (
      window as unknown as { restoreLetteringStorage(): void }
    ).restoreLetteringStorage(),
  );
  const comic = await page.context().newPage();
  await comic.goto("/tools/comicalizer");
  await comic
    .getByLabel("剧本", { exact: true })
    .fill("1P\n小雨：漫画对白［远景］");
  await lettering
    .getByLabel("联动分镜工具", { exact: true })
    .selectOption("comicalizer");
  await lettering.getByLabel("拟声文字", { exact: true }).fill("COMIC");
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    comic.locator(".story-canvas [data-story-lettering]"),
  ).toHaveCount(1);
  await expect(comic.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "小雨：漫画对白",
  );
  await expect(comic.getByLabel("已发送拟声文本", { exact: true })).toHaveValue(
    "COMIC",
  );
  const beforeEmpty = await comic.evaluate(() =>
    localStorage.getItem("oy-comic"),
  );
  await lettering.getByLabel("拟声文字", { exact: true }).fill(" ");
  await lettering
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    lettering.getByText("没有可发送的可见拟声字。", { exact: true }),
  ).toBeVisible();
  expect(await comic.evaluate(() => localStorage.getItem("oy-comic"))).toBe(
    beforeEmpty,
  );
  await comic.close();
  await lettering.close();
});

test("story panels receive styled dialogue and visible face-aligned effects across tabs, with faithful PNG/ZIP and persistent projects", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/tools/namegacha");
  await page
    .getByLabel("对白（每行一个画格）", { exact: true })
    .fill(
      "1P\n小星：保留这句［中景］\n小雨：再说一句［远景］\n2P\n小星：目标对白［特写］",
    );
  await page
    .getByRole("button", { name: "12 种备选方案", exact: true })
    .click();
  await page
    .getByRole("button", { name: "选择分镜变体 4", exact: true })
    .click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(
    page.locator('.story-canvas [data-bubble-text="path"]'),
  ).not.toHaveCount(0);
  const actors = page.locator('.story-canvas g[stroke="#333640"]'),
    beforeActors = await actors.evaluateAll((elements) =>
      elements.map((element) => element.outerHTML),
    );
  const bubblePending = page.waitForEvent("popup");
  await page.getByRole("link", { name: "用气泡工具编辑", exact: true }).click();
  const bubble = await bubblePending;
  await bubble.waitForLoadState();
  await expect(bubble.getByLabel("目标画格", { exact: true })).toHaveValue(
    "1-0",
  );
  await expect(bubble.getByLabel("对白", { exact: true })).toHaveValue(
    "小星：目标对白",
  );
  await bubble.getByRole("button", { name: "普通对白", exact: true }).click();
  await setControl(bubble, "纸色", "#ff2020");
  await setControl(bubble, "墨色", "#0055aa");
  await bubble.getByLabel("SVG 文字转路径", { exact: true }).uncheck();
  await bubble.getByLabel("对白人物", { exact: true }).selectOption("1");
  await bubble.getByLabel("同时发送对白", { exact: true }).uncheck();
  await bubble.getByLabel("对白", { exact: true }).fill("还不能替换原对白");
  await bubble
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "小星：目标对白",
  );
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    1,
  );
  await expect(page.getByLabel("气泡对白人物", { exact: true })).toHaveValue(
    "1",
  );
  expect(
    await actors.evaluateAll((elements) =>
      elements.map((element) => element.outerHTML),
    ),
  ).toEqual(beforeActors);
  await bubble.getByLabel("同时发送对白", { exact: true }).check();
  await bubble.getByLabel("对白", { exact: true }).fill("全新的对白，保留中文");
  await bubble
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "全新的对白，保留中文",
  );
  await bubble.getByLabel("接收气泡", { exact: true }).selectOption("-1");
  await bubble.getByRole("button", { name: "旁白", exact: true }).click();
  await bubble.getByLabel("对白", { exact: true }).fill("第二个气泡");
  await bubble
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    2,
  );
  await page.getByLabel("编辑气泡", { exact: true }).selectOption("0");
  await setControl(page, "气泡中心 X", 30);
  await setControl(page, "气泡中心 Y", 30);
  await setControl(page, "画格气泡倍率", 1.3);
  await expect(page.getByLabel("当前气泡对白", { exact: true })).toHaveValue(
    "全新的对白，保留中文",
  );

  const effectsPending = page.waitForEvent("popup");
  await page.getByRole("link", { name: "用效果工具编辑", exact: true }).click();
  const effects = await effectsPending;
  await effects.waitForLoadState();
  await expect(effects.getByLabel("目标画格", { exact: true })).toHaveValue(
    "1-0",
  );
  await setControl(effects, "图层颜色", "#008855");
  await setControl(effects, "图形数量", 240);
  await setControl(effects, "线条／网点粗细", 8);
  await effects.getByRole("button", { name: /添加图层/ }).click();
  await setControl(effects, "图层颜色", "#ff00ff");
  await effects
    .getByRole("button", { name: "隐藏图层 2", exact: true })
    .click();
  await effects.getByLabel("效果中心对齐", { exact: true }).selectOption("1");
  await effects
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.locator(".story-canvas [data-story-effect]")).toHaveCount(
    1,
  );
  await expect(page.getByLabel("画格效果中心", { exact: true })).toHaveValue(
    "1",
  );
  const saved = JSON.parse(
    await page.evaluate(() => localStorage.getItem("oy-storyboard")!),
  );
  expect(saved.variant).toBe(3);
  expect(saved.overrides["1-0"].effects[0].settings.layers).toHaveLength(1);
  expect(saved.overrides["1-0"].effects[0].settings.layers[0].color).toBe(
    "#008855",
  );

  const svg = Buffer.from(await downloadBytes(page, "SVG")).toString();
  expect(svg).toContain("<text");
  expect(svg).toContain("全新的对白，保留中文");
  expect(svg).toContain("data-story-effect=");
  expect(svg).not.toContain("#ff00ff");
  const expectedHash = await page
    .locator(".story-canvas svg")
    .evaluate(async (element) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(element))}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 2400;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", pixels.buffer)),
      ]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
    });
  const { png, rgba } = decode(await downloadBytes(page, "PNG"));
  expect([png.width, png.height]).toEqual([1800, 2400]);
  expect(createHash("sha256").update(rgba).digest("hex")).toBe(expectedHash);
  expect(greenPixels(rgba)).toBeGreaterThan(1000);
  expect([
    ...rgba.slice((1200 * png.width + 15) * 4, (1200 * png.width + 15) * 4 + 4),
  ]).toEqual([255, 255, 255, 255]);
  const files = unzipSync(await downloadBytes(page, "图层 ZIP"));
  expect(strFromU8(files["合成.svg"])).toContain("<text");
  expect(
    createHash("sha256").update(decode(files["合成.png"]).rgba).digest("hex"),
  ).toBe(expectedHash);
  const panelLayer = Object.keys(files).find(
    (name) => name.includes("画格 1") && name.endsWith(".png"),
  )!;
  expect(greenPixels(decode(files[panelLayer]).rgba)).toBeGreaterThan(1000);
  expect(decode(files[panelLayer]).rgba[3]).toBe(0);
  const projectBytes = await downloadBytes(page, "保存项目"),
    exported = JSON.parse(Buffer.from(projectBytes).toString());
  expect(exported.data.variant).toBe(3);
  expect(exported.data.overrides["1-0"].balloons).toHaveLength(2);
  await page.reload();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    2,
  );
  await expect(page.locator(".story-canvas [data-story-effect]")).toHaveCount(
    1,
  );
  await expect(page.getByLabel("气泡中心 X", { exact: true })).toHaveValue(
    "30",
  );
  await page.getByRole("button", { name: "加载示例故事", exact: true }).click();
  await expect(page.locator(".story-canvas [data-story-effect]")).toHaveCount(
    0,
  );
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "storyboard.json",
    mimeType: "application/json",
    buffer: Buffer.from(projectBytes),
  });
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    2,
  );
  await expect(page.locator(".story-canvas [data-story-effect]")).toHaveCount(
    1,
  );
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "全新的对白，保留中文",
  );
  await bubble.close();
  await effects.close();
});

test("comic-panel transfer reports blocked storage without changing the target and succeeds after permission is restored", async ({
  page,
}) => {
  const shared = encodeProject("comicalizer", {
    script: "1P\n分享项目原对白",
    seed: "shared-transfer",
    tone: "Everyday",
    cast: 2,
    variant: 0,
    overrides: {},
  });
  await page.goto(`/tools/comicalizer#project=${shared}`);
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "分享项目原对白",
  );
  const pending = page.waitForEvent("popup");
  await page.getByRole("link", { name: "用气泡工具编辑", exact: true }).click();
  const bubble = await pending;
  await bubble.waitForLoadState();
  await expect(bubble.getByLabel("联动分镜工具", { exact: true })).toHaveValue(
    "comicalizer",
  );
  await bubble.getByLabel("对白", { exact: true }).fill("不应写入");
  const before = await page.evaluate(() => localStorage.getItem("oy-comic"));
  await bubble.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "oy-comic")
        throw new DOMException("本地存储容量已满", "QuotaExceededError");
      return original.call(this, key, value);
    };
    Object.defineProperty(window, "restoreTransferStorage", {
      value: () => {
        Storage.prototype.setItem = original;
      },
    });
  });
  await bubble
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(
    bubble.getByText("本地存储容量已满", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("oy-comic"))).toBe(
    before,
  );
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    0,
  );
  await bubble.evaluate(() =>
    (
      window as unknown as { restoreTransferStorage(): void }
    ).restoreTransferStorage(),
  );
  await bubble.getByLabel("对白", { exact: true }).fill("恢复授权后的对白");
  await bubble
    .getByRole("button", { name: "发送到这个画格", exact: true })
    .click();
  await expect(page.getByLabel("当前画格对白", { exact: true })).toHaveValue(
    "恢复授权后的对白",
  );
  await expect(page.locator(".story-canvas [data-story-balloon]")).toHaveCount(
    1,
  );
  await bubble.close();
});
