import test from "node:test";
import assert from "node:assert/strict";
import { strFromU8, strToU8, zlibSync } from "fflate";
import { encodeProject, decodeProject } from "../src/lib/share";
import { parseScript, renderStoryPage } from "../src/lib/story";
import { thumbnailSvg } from "../src/lib/graphics";
import { godotFiles } from "../src/lib/animation-export";
import { motionPatterns } from "../src/lib/animation";

test("Chinese project links round-trip Unicode without changing canonical settings", () => {
  const data = {
    title: "一起创造新世界",
    type: "Classroom",
    nested: { camera: [1, 2, 3] },
  };
  assert.deepEqual(decodeProject(encodeProject("room", data)), {
    version: 1,
    tool: "room",
    data,
  });
  assert.throws(() => encodeProject("room", "汉".repeat(340000)), /项目过大/);
  assert.throws(() => decodeProject("a".repeat(32001)), /过长/);
  assert.throws(() => decodeProject("invalid-payload"));
  const oversized = btoa(
    String.fromCharCode(
      ...zlibSync(
        strToU8(
          JSON.stringify({
            version: 1,
            tool: "room",
            data: "x".repeat(1100000),
          }),
        ),
      ),
    ),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_");
  assert.throws(() => decodeProject(oversized));
  assert.throws(() =>
    decodeProject(encodeProject("room", {}).replace(/.$/, "!")),
  );
});

test("Chinese script metadata, numbered pages and camera directions render correctly", () => {
  const pages = parseScript(
    "标题：新世界\n角色：小星，小雨\n阅读方向：从右到左\n第 1 页\n1：你好。［特写］\n2：一起出发。［远景］\n第 2 页\n1：新的旅程。［惊讶］",
  );
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].panels, [
    { text: "你好。", direction: "特写" },
    { text: "一起出发。", direction: "远景" },
  ]);
  const firstLayer = renderStoryPage(pages[0], "zh", "Everyday", 2, {}, 0, 0);
  assert.match(firstLayer, /你好。/);
  assert.doesNotMatch(firstLayer, /一起出发。/);
  assert.doesNotMatch(
    firstLayer,
    /<rect width="600" height="800" fill="white"/,
  );
  assert.notEqual(
    firstLayer,
    renderStoryPage(pages[0], "zh", "Everyday", 2, {}, 0, 1),
  );
});

test("thumbnail layers isolate text and decoration without leaking background opacity", () => {
  const args = ["新的故事", "今天开始", "zh", 1, 616, 353, ""] as const;
  assert.match(thumbnailSvg(...args), /新的故事/);
  const title = thumbnailSvg(...args, "title");
  assert.match(title, /新的故事/);
  assert.doesNotMatch(title, /今天开始|<rect|<circle/);
  assert.doesNotMatch(thumbnailSvg(...args, "background"), /<text/);
  assert.match(thumbnailSvg(...args, "subtitle"), /今天开始/);
});

test("Godot resources preserve nine layer parameters and reference three packed masks", () => {
  const layers = Array.from({ length: 9 }, (_, i) => ({
    pattern: motionPatterns[i],
    amplitude: i + 1,
    speed: 2,
    direction: 45,
  }));
  const bytes = new Uint8Array([1, 2, 3]);
  const files = godotFiles(bytes, [bytes, bytes, bytes], layers);
  assert.equal(Object.keys(files).length, 10);
  const material = strFromU8(files["oyasumi_wiggle/motion.tres"]);
  assert.match(
    material,
    /amplitudes = PackedFloat32Array\(1, 2, 3, 4, 5, 6, 7, 8, 9\)/,
  );
  assert.match(
    material,
    /patterns = PackedInt32Array\(0, 1, 2, 3, 4, 5, 6, 7, 8\)/,
  );
  for (let i = 1; i <= 3; i++) assert.ok(material.includes(`mask-${i}.png`));
  assert.deepEqual(
    JSON.parse(strFromU8(files["oyasumi_wiggle/params.json"])).layers,
    layers,
  );
  assert.throws(() => godotFiles(bytes, [bytes], layers), /9 个蒙版/);
});
