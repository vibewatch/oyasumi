import { test } from "node:test";
import assert from "node:assert/strict";
import { randomFromSeed, escapeXml } from "../src/lib/random";
import {
  bubbleSvg,
  bubbleTypes,
  effectMarkup,
  effectTypes,
  generatePanels,
  letteringSvg,
  panelSvg,
  thumbnailSvg,
} from "../src/lib/graphics";
import {
  makePose,
  makeRoom,
  makeWorld,
  osmBuildings,
  poseActions,
  roomTypes,
  worldTypes,
} from "../src/lib/scene-data";
import { parseScript, renderStoryPage, sampleScript } from "../src/lib/story";
import { markdownOutline } from "../src/lib/markdown";
import {
  motionOffset,
  motionPatterns,
  renderMotion,
} from "../src/lib/animation";

test("seeded random streams are reproducible and distinct", () => {
  const sequence = (seed: string) => {
    const random = randomFromSeed(seed);
    return Array.from({ length: 10 }, random);
  };
  assert.deepEqual(sequence("a"), sequence("a"));
  assert.notDeepEqual(sequence("a"), sequence("b"));
  assert.ok(sequence("hello").every((value) => value >= 0 && value < 1));
});

test("panel generation preserves exact counts, gutters, bounds, and reading order", () => {
  for (const count of [1, 2, 6, 12])
    for (const rows of [1, 3, 6])
      for (const seed of ["a", "b", "日本語"]) {
        const panels = generatePanels({
          count,
          rows,
          seed,
          width: 600,
          height: 800,
          gap: 12,
          slant: 100,
        });
        assert.equal(panels.length, count);
        for (const panel of panels) {
          assert.ok(panel.w > 0 && panel.h > 0);
          assert.ok(panel.x >= 29.99 && panel.y >= 29.99);
          assert.ok(panel.x + panel.w <= 570.01 && panel.y + panel.h <= 770.01);
        }
        for (let i = 1; i < panels.length; i++) {
          const current = panels[i],
            previous = panels[i - 1];
          assert.ok(current.y > previous.y || current.x < previous.x);
        }
      }
});

test("clean panel export excludes reading-order labels", () => {
  const panels = generatePanels({
    count: 6,
    rows: 3,
    seed: "a",
    width: 600,
    height: 800,
    gap: 12,
    slant: 25,
  });
  assert.equal(
    (panelSvg(panels, 600, 800, 4, false).match(/<text/g) ?? []).length,
    0,
  );
  assert.equal(
    (panelSvg(panels, 600, 800, 4, true).match(/<text/g) ?? []).length,
    6,
  );
});

test("all sixteen bubble types generate finite, escaped SVG", () => {
  for (const type of bubbleTypes) {
    const svg = bubbleSvg({
      text: '<img onerror="evil()"> & hello',
      type,
      seed: "a",
      fontSize: 24,
      stroke: 3,
      fill: "#fff",
      color: "#222",
      vertical: false,
      tailX: 100,
      tailY: 450,
      noise: 100,
      padding: 20,
      showText: true,
      transparent: true,
    });
    assert.ok(svg.startsWith("<svg"));
    assert.ok(!svg.includes("NaN"));
    assert.ok(!svg.includes("<img"));
    assert.ok(svg.includes("&lt;img"));
  }
});

test("all twenty-seven effect types generate finite SVG", () => {
  for (const type of effectTypes) {
    const svg = effectMarkup(
      {
        id: "test",
        type,
        count: 80,
        weight: 3,
        radius: 100,
        color: "#222",
        opacity: 60,
        seed: "a",
      },
      -50,
      900,
      800,
      600,
    );
    assert.ok(svg.length > 50);
    assert.ok(!svg.includes("NaN") && !svg.includes("Infinity"));
    assert.match(svg, /opacity="0.6"/);
  }
});

test("lettering and thumbnails escape arbitrary user text", () => {
  const svg = letteringSvg({
    text: "<&>",
    size: 100,
    rotation: 0,
    spacing: 0,
    bend: 1,
    fill: "#222",
    outline: "#fff",
    outlineWidth: 3,
    family: "serif",
    offsets: [],
  });
  assert.match(svg, /&lt;/);
  assert.match(svg, /&amp;/);
  const thumb = thumbnailSvg(
    "<script>",
    "hello & goodbye",
    "seed",
    3,
    1280,
    720,
  );
  assert.ok(!thumb.includes("<script>"));
  assert.match(thumb, /hello &amp; goodbye/);
  assert.equal(
    thumb,
    thumbnailSvg("<script>", "hello & goodbye", "seed", 3, 1280, 720),
  );
});

test("script parsing supports Japanese numbering, directions, and explicit pages", () => {
  const pages = parseScript(
    "タイトル：Test\n1P\n1：A「こんにちは」［クローズアップ］\n2：B: Hi [wide]\n2P\n1: The end",
  );
  assert.equal(pages.length, 2);
  assert.equal(pages[0].panels.length, 2);
  assert.equal(pages[0].panels[0].direction, "クローズアップ");
  assert.equal(pages[0].panels[1].text, "B: Hi");
  assert.equal(parseScript("").length, 0);
});

test("long scripts paginate rather than overflow or lose panels", () => {
  const pages = parseScript(
    Array.from({ length: 25 }, (_, i) => `A: Line ${i}`).join("\n"),
  );
  assert.deepEqual(
    pages.map((page) => page.panels.length),
    [12, 12, 1],
  );
  assert.equal(pages.flatMap((page) => page.panels).length, 25);
});

test("story rendering is seeded and safely includes edited dialogue", () => {
  const page = parseScript(sampleScript)[0];
  const first = renderStoryPage(page, "a", "Surprise", 2, {}, 0);
  assert.equal(first, renderStoryPage(page, "a", "Surprise", 2, {}, 0));
  assert.ok(!first.includes("NaN"));
  const edit = renderStoryPage(
    page,
    "a",
    "Everyday",
    2,
    {
      "0-0": {
        shot: "Close-up",
        locked: true,
        seed: "fixed",
        text: "<unsafe>",
      },
    },
    0,
  );
  assert.match(edit, /&lt;unsafe&gt;/);
});

test("room and world generators are deterministic for every supported preset", () => {
  for (const type of roomTypes) {
    assert.deepEqual(
      makeRoom(type, "a", 8, 8, 70),
      makeRoom(type, "a", 8, 8, 70),
    );
    assert.ok(makeRoom(type, "a", 8, 8, 70).length > 8);
  }
  for (const type of worldTypes) {
    const scene = makeWorld(type, "a", 70, 2);
    assert.deepEqual(scene, makeWorld(type, "a", 70, 2));
    assert.ok(scene.length > 20);
    assert.ok(
      scene.every(
        (item) =>
          item.position.every(Number.isFinite) &&
          item.size.every((value) => value > 0),
      ),
    );
  }
});

test("all twenty-three poses have valid, uniquely identified geometry", () => {
  for (const action of poseActions)
    for (const phase of [0, 50, 100]) {
      const scene = makePose(action, phase, 80, 20, "pose");
      assert.ok(scene.length >= 20);
      assert.equal(new Set(scene.map((item) => item.id)).size, scene.length);
      assert.ok(
        scene.every((item) =>
          [...item.position, ...item.rotation, ...item.size].every(
            Number.isFinite,
          ),
        ),
      );
    }
});

test("OSM conversion uses real footprints and falls back for missing heights", () => {
  const geometry = [
    { lat: 35, lon: 139 },
    { lat: 35.0001, lon: 139 },
    { lat: 35.0001, lon: 139.0001 },
    { lat: 35, lon: 139.0001 },
  ];
  const scene = osmBuildings(
    [
      { type: "way", id: 1, tags: { building: "yes", height: "18" }, geometry },
      {
        type: "way",
        id: 2,
        tags: { building: "yes", "building:levels": "5" },
        geometry,
      },
      {
        type: "way",
        id: 3,
        tags: { building: "yes", height: "unknown", "building:levels": "bad" },
        geometry,
      },
    ],
    35,
    139,
  );
  assert.deepEqual(
    scene.map((item) => item.size[1]),
    [18, 15, 9],
  );
  assert.ok(scene.every((item) => item.points?.length === 4));
  assert.equal(
    osmBuildings(
      [{ type: "way", id: 5, tags: { highway: "road" }, geometry }],
      35,
      139,
    ).length,
    0,
  );
});

test("Markdown outline ignores fenced code and disambiguates headings", () => {
  const outline = markdownOutline(
    "# Hello\n```md\n# not a heading\n```\n## Hello\n### 日本語\n~~~\n# skip\n~~~\n## **Bold**",
  );
  assert.deepEqual(
    outline.map((heading) => heading.id),
    ["hello", "hello-1", "日本語", "bold"],
  );
});

test("every animation pattern has finite bounded offsets", () => {
  for (const pattern of motionPatterns)
    for (const time of [0, 1, 9]) {
      const offset = motionOffset(pattern, time, 0.5, -0.8);
      assert.ok(
        offset.every((value) => Number.isFinite(value) && Math.abs(value) < 3),
      );
    }
});

test("unmasked pixels and still motion reproduce the source exactly", () => {
  const source = new Uint8ClampedArray([
    255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 128,
  ]);
  const output = new Uint8ClampedArray(source.length);
  const layer = { pattern: "Sway", amplitude: 10, speed: 1, direction: 0 };
  renderMotion(source, [new Uint8ClampedArray(4)], [layer], 2, 2, 1, output);
  assert.deepEqual(output, source);
  renderMotion(
    source,
    [new Uint8ClampedArray(4).fill(255)],
    [{ ...layer, pattern: "Still" }],
    2,
    2,
    1,
    output,
  );
  assert.deepEqual(output, source);
});

test("animation displacement moves masked pixels without changing source data", () => {
  const source = new Uint8ClampedArray(
    Array.from({ length: 8 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i)),
  );
  const original = source.slice(),
    output = new Uint8ClampedArray(source.length);
  renderMotion(
    source,
    [new Uint8ClampedArray(8).fill(255)],
    [{ pattern: "Shake", amplitude: 4, speed: 1, direction: 0 }],
    8,
    1,
    1,
    output,
  );
  assert.notDeepEqual(output, source);
  assert.deepEqual(source, original);
});

test("XML escaping covers quotes and attribute delimiters", () => {
  assert.equal(escapeXml(`<&"'`), "&lt;&amp;&quot;&apos;");
});
