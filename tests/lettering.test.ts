import test, { before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  letteringSvg,
  letteringShadowSvg,
  letteringAfterimageSvg,
  letteringNegativeAreaSvg,
  letteringShakeSvg,
  type LetterOptions,
} from "../src/lib/graphics";
import {
  letteringBounds,
  letteringCharacters,
  letteringGradientDots,
  letteringAfterimageDirections,
  validLetterSettings,
} from "../src/lib/lettering";
import {
  bubbleTextWidth,
  outlinedTextRun,
  registerBubbleFont,
} from "../src/lib/bubble-font";

const settings: LetterOptions = {
  text: "We\u0301甲",
  size: 100,
  rotation: 0,
  spacing: 8,
  bend: 0,
  fill: "#24242b",
  outline: "#ffffff",
  outlineWidth: 12,
  family: "Noto Sans SC",
  offsets: [],
  outlineGlyphs: true,
  direction: "horizontal",
  bold: false,
  italic: false,
};
before(async () => {
  await registerBubbleFont(
    new Uint8Array(await readFile("public/fonts/NotoSansSC.ttf")),
    "Noto Sans SC",
  );
});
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

test("lettering outlines shaped graphemes and preserves kerning, mark ownership and standalone layer positions", () => {
  assert.deepEqual(letteringCharacters("e\u0301👩‍💻甲"), ["e\u0301", "👩‍💻", "甲"]);
  assert.equal(letteringCharacters("甲".repeat(33)).length, 32);
  const run = outlinedTextRun("e\u0301甲", 100, "Noto Sans SC")!;
  assert.deepEqual(
    run.glyphs.map((glyph) => glyph.index),
    [0, 0, 1],
  );
  assert.ok(
    outlinedTextRun("AV", 100, "Noto Sans SC")!.glyphs.reduce(
      (sum, glyph) => sum + glyph.advance,
      0,
    ) *
      run.scale <
      bubbleTextWidth("A", 100) + bubbleTextWidth("V", 100),
  );
  const svg = letteringSvg(settings);
  assert.equal(positions(svg).length, 3);
  assert.ok(svg.includes("<path"));
  assert.ok(!svg.includes("<text"));
  assert.ok(!svg.includes("font-family"));
  assert.equal(outlinedTextRun("🙂", 100, "Noto Sans SC"), null);
  assert.equal(outlinedTextRun("甲", 100, "unregistered"), null);
  assert.ok(outlinedTextRun(" ", 100, "Noto Sans SC"));
  assert.ok(svg.includes('stroke-width="120"'));
  const layer = letteringSvg(settings, 1);
  assert.deepEqual(positions(layer), [positions(svg)[1]]);
  assert.ok(layer.includes("<title>e\u0301</title>"));
  assert.ok(!layer.includes("<title>W</title>"));
  const edited = letteringSvg({
    ...settings,
    offsets: [
      { x: 0, y: 0, rotation: 0 },
      { x: 23, y: -17, rotation: 40 },
    ],
  });
  assert.equal(positions(edited)[1].x, positions(svg)[1].x + 23);
  assert.equal(positions(edited)[1].y, positions(svg)[1].y - 17);
  assert.deepEqual(positions(edited)[2], positions(svg)[2]);
});

test("lettering lays out vertical forms and right-to-left shaped clusters without reversing combining marks", () => {
  const vertical = positions(
    letteringSvg({ ...settings, text: "甲乙丙", direction: "vertical" }),
  );
  assert.ok(vertical.every((point) => point.x === 450));
  assert.equal(vertical[1].y - vertical[0].y, settings.size + settings.spacing);
  const rtl = letteringSvg({ ...settings, direction: "rtl" });
  assert.deepEqual(
    positions(rtl).map((point) => point.index),
    [2, 1, 0],
  );
  assert.ok(positions(rtl)[0].x < positions(rtl)[2].x);
  assert.deepEqual(
    outlinedTextRun("e\u0301甲", 100, "Noto Sans SC", false, "rtl")!.glyphs.map(
      (glyph) => glyph.index,
    ),
    [1, 0, 0],
  );
  assert.ok(!rtl.includes("<text"));
  const unsupported = letteringSvg({
    ...settings,
    text: "سلام",
    family: "unregistered",
    direction: "rtl",
  });
  assert.ok(
    unsupported.includes('direction="rtl" unicode-bidi="bidi-override"'),
  );
  assert.equal((unsupported.match(/<text /g) ?? []).length, 1);
  assert.ok(!unsupported.includes("<path"));
  assert.ok(
    letteringSvg({ ...settings, text: "<&", outlineGlyphs: false }).includes(
      "&lt;",
    ),
  );
});

test("legacy lettering retains its original geometry while isolated layers keep full-text spacing", () => {
  const { outlineGlyphs, direction, bold, italic, ...legacy } = settings;
  void outlineGlyphs;
  void direction;
  void bold;
  void italic;
  const svg = letteringSvg({ ...legacy, text: "Wi甲" });
  assert.ok(svg.includes('x="370" y="270"'));
  assert.ok(svg.includes('font-weight="900" font-style="italic"'));
  const layer = letteringSvg({ ...legacy, text: "Wi甲" }, 1);
  assert.ok(layer.includes('x="450" y="270"'));
  assert.equal((layer.match(/<text /g) ?? []).length, 1);
  assert.ok(layer.includes(">i</text>"));
});

test("lettering projects accept legacy and shaped settings but reject unsafe numbers, extra font data and split-character limits", () => {
  assert.equal(validLetterSettings(settings), true);
  const { outlineGlyphs, direction, bold, italic, ...legacy } = settings;
  void outlineGlyphs;
  void direction;
  void bold;
  void italic;
  assert.equal(validLetterSettings(legacy), true);
  for (const patch of [
    { size: Infinity },
    { spacing: -31 },
    { text: "甲".repeat(33) },
    { text: "👩‍💻".repeat(33) },
    { direction: "up" },
    { bold: 1 },
    { fill: '"><script>' },
    { family: "unregistered" },
    { fontData: [1, 2, 3] },
    { offsets: [{ x: NaN, y: 0, rotation: 0 }] },
  ])
    assert.equal(validLetterSettings({ ...settings, ...patch }), false);
  assert.equal(
    validLetterSettings({ ...settings, text: "👩‍💻".repeat(32) }),
    true,
  );
});

test("gray blends ink with white and hollow fills preserve global face cutouts, source layout and scoped shadow masks", () => {
  const gray = {
    ...settings,
    fill: "#111111",
    fillMode: "gray" as const,
    grayShade: 45,
  };
  assert.ok(letteringSvg(gray).includes('fill="#949494"'));
  assert.ok(
    letteringSvg({ ...gray, fill: "#008855" }).includes('fill="#8cc9b3"'),
  );
  assert.deepEqual(
    positions(letteringSvg(gray)),
    positions(letteringSvg(settings)),
  );
  const hollow: LetterOptions = {
    ...settings,
    text: "甲乙",
    fillMode: "lineOnly",
    outlineWidth: 0,
  };
  const svg = letteringSvg(hollow);
  assert.equal((svg.match(/<svg /g) ?? []).length, 1);
  assert.equal((svg.match(/mask-type="luminance"/g) ?? []).length, 2);
  assert.deepEqual(
    positions(svg),
    positions(letteringSvg({ ...settings, text: "甲乙" })),
  );
  const layer = letteringSvg(hollow, 0);
  assert.equal(positions(layer).length, 1);
  assert.ok(layer.includes('fill="none"'));
  assert.ok(layer.includes('stroke-width="60"'));
  assert.ok(layer.includes('fill="#000000"'));
  assert.equal((layer.match(/<path /g) ?? []).length, 3);
  const shadow = letteringSvg({
    ...hollow,
    shadow: { type: "drop", distance: 15, angle: 0, color: hollow.fill },
  });
  const ids = [...shadow.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const [, id] of shadow.matchAll(/url\(#([^)]+)\)/g))
    assert.ok(ids.includes(id));
  assert.equal(validLetterSettings(gray), true);
  assert.equal(validLetterSettings(hollow), true);
  for (const grayShade of [4, 96, NaN, Infinity, "45"])
    assert.equal(validLetterSettings({ ...gray, grayShade }), false);
});

test("static shake creates bounded symmetric hollow contours and stays separate from every foreground and effect layer", () => {
  const options: LetterOptions = {
    ...settings,
    text: "甲乙",
    fillMode: "negative",
    negativePadding: 20,
    afterimage: { spacing: 10, count: 2 },
    shadow: { type: "drop", distance: 8, angle: 45, color: "#ff0000" },
    shake: { amplitude: 10, count: 4, angle: 0 },
  };
  const layer = letteringShakeSvg(options);
  assert.equal((layer.match(/<use /g) ?? []).length, 16);
  assert.ok(layer.includes('fill="none"'));
  assert.ok(layer.includes('stroke="#24242b"'));
  assert.ok(layer.includes('stroke-width="40"'));
  for (const distance of [-10, 10, -20, 20, -30, 30, -40, 40])
    assert.ok(layer.includes(`translate(${distance} 0)`));
  for (const excluded of [
    "data-letter-index",
    "data-letter-afterimage",
    "data-letter-negative",
    "data-letter-shadow",
    "#ffffff",
  ])
    assert.ok(!layer.includes(excluded));
  const combined = letteringSvg(options);
  assert.ok(
    combined.indexOf("data-letter-afterimage") <
      combined.indexOf("data-letter-shake"),
  );
  assert.ok(
    combined.indexOf("data-letter-shake") <
      combined.indexOf("data-letter-shadow"),
  );
  assert.equal(
    letteringSvg(options, 1),
    letteringSvg(
      {
        ...options,
        shake: undefined,
        shadow: undefined,
        afterimage: undefined,
      },
      1,
    ),
  );
  for (const effect of [
    letteringNegativeAreaSvg(options),
    letteringAfterimageSvg(options),
    letteringShadowSvg(options),
  ])
    assert.ok(!effect.includes("data-letter-shake"));
  assert.equal(
    letteringSvg({ ...options, shake: { ...options.shake!, amplitude: 0 } }),
    letteringSvg({ ...options, shake: undefined }),
  );
  assert.equal(
    (
      letteringShakeSvg({
        ...options,
        shake: { amplitude: 1e9, count: 1e9, angle: 0 },
      }).match(/<use /g) ?? []
    ).length,
    16,
  );
  assert.equal(validLetterSettings(options), true);
  for (const shake of [
    null,
    [],
    { amplitude: -1, count: 2, angle: 0 },
    { amplitude: 16, count: 2, angle: 0 },
    { amplitude: 4, count: 1.5, angle: 0 },
    { amplitude: 4, count: 5, angle: 0 },
    { amplitude: 4, count: 2, angle: 180 },
    { amplitude: NaN, count: 2, angle: 0 },
    { amplitude: 4, count: 2, angle: 0, fontData: [1] },
  ])
    assert.equal(validLetterSettings({ ...settings, shake }), false);
});

test("negative fills expand dark surrounds behind white faces without changing glyph layout or duplicating areas in character layers", () => {
  const negative: LetterOptions = {
    ...settings,
    fillMode: "negative",
    negativePadding: 20,
  };
  const area = letteringNegativeAreaSvg(negative);
  assert.ok(area.includes('stroke-width="520"'));
  assert.ok(area.includes('stroke-width="400"'));
  assert.ok(area.includes('fill="#24242b"'));
  assert.ok(!area.includes("data-letter-index"));
  const svg = letteringSvg(negative);
  assert.ok(
    svg.indexOf("data-letter-negative") < svg.indexOf("data-letter-index"),
  );
  assert.deepEqual(positions(svg), positions(letteringSvg(settings)));
  assert.ok(svg.includes('fill="#ffffff"'));
  const layer = letteringSvg(negative, 1);
  assert.ok(!layer.includes("data-letter-negative"));
  assert.deepEqual(positions(layer), [positions(svg)[1]]);
  assert.equal(
    letteringSvg({ ...negative, negativePadding: 0 }),
    letteringSvg({ ...settings, fillMode: "white" }),
  );
  assert.ok(
    letteringShadowSvg({
      ...negative,
      shadow: { type: "drop", angle: 0, distance: 15, color: "#ff0000" },
    }).includes('stroke-width="400"'),
  );
  assert.equal(validLetterSettings(negative), true);
  for (const negativePadding of [-1, 31, NaN, Infinity, "20"])
    assert.equal(validLetterSettings({ ...negative, negativePadding }), false);
});

test("afterimages follow individual rotated baselines, fade without outlines and remain separate from shadows and glyph layers", () => {
  const options: LetterOptions = {
    ...settings,
    text: "甲乙",
    fillMode: "dotGradient",
    rotation: 20,
    outerOutlines: [{ color: "#ff0000", width: 15 }],
    offsets: [
      { x: 20, y: -15, rotation: 70 },
      { x: 0, y: 0, rotation: -20 },
    ],
    afterimage: { spacing: 30, count: 4 },
    shadow: { type: "drop", distance: 15, angle: 0, color: "#ff0000" },
  };
  const directions = letteringAfterimageDirections(options);
  assert.ok(Math.abs(directions[0].dx) < 1e-10);
  assert.equal(directions[0].dy, -1);
  assert.equal(directions[1].dx, -1);
  assert.ok(Math.abs(directions[1].dy) < 1e-10);
  const ghost = letteringAfterimageSvg(options);
  assert.equal((ghost.match(/<use /g) ?? []).length, 8);
  assert.equal((ghost.match(/<svg /g) ?? []).length, 1);
  assert.ok(ghost.includes('opacity="0.12"'));
  assert.ok(ghost.includes('opacity="0.5"'));
  assert.ok(ghost.includes('fill="#666666"'));
  for (const excluded of [
    "#ffffff",
    "#ff0000",
    "data-letter-index",
    "data-letter-shadow",
    "data-letter-tone",
    "<circle",
  ])
    assert.ok(!ghost.includes(excluded));
  const combined = letteringSvg(options);
  assert.ok(
    combined.indexOf("data-letter-afterimage") <
      combined.indexOf("data-letter-shadow"),
  );
  assert.ok(
    combined.indexOf("data-letter-shadow") <
      combined.indexOf("data-letter-index"),
  );
  assert.equal(
    letteringSvg(options, 0),
    letteringSvg({ ...options, shadow: undefined, afterimage: undefined }, 0),
  );
  assert.ok(!letteringShadowSvg(options).includes("data-letter-afterimage"));
  assert.ok(
    letteringAfterimageDirections({ ...settings, direction: "rtl" }).every(
      (d) => d.dx === 1 && d.dy === 0,
    ),
  );
  assert.ok(
    letteringAfterimageDirections({ ...settings, direction: "vertical" }).every(
      (d) => d.dx === 0 && d.dy === -1,
    ),
  );
  assert.equal(
    (
      letteringAfterimageSvg({
        ...options,
        afterimage: { spacing: 1e9, count: 1e9 },
      }).match(/<use /g) ?? []
    ).length,
    8,
  );
  assert.equal(
    validLetterSettings({ ...settings, afterimage: { spacing: 30, count: 4 } }),
    true,
  );
  for (const afterimage of [
    null,
    [],
    { spacing: 1, count: 2 },
    { spacing: 31, count: 2 },
    { spacing: NaN, count: 2 },
    { spacing: 10, count: 0 },
    { spacing: 10, count: 5 },
    { spacing: 10, count: 1.5 },
    { spacing: 10, count: 2, fontData: [1] },
  ])
    assert.equal(validLetterSettings({ ...settings, afterimage }), false);
});

test("lettering shadows retain original outlines, isolate foreground layers and bound continuous extrusion", () => {
  const options: LetterOptions = {
    ...settings,
    shadow: { type: "drop", distance: 20, angle: 0, color: "#ff0000" },
    fillMode: "dotGradient",
  };
  const layer = letteringShadowSvg(options);
  assert.equal((layer.match(/<svg /g) ?? []).length, 1);
  assert.equal((layer.match(/<use /g) ?? []).length, 1);
  assert.ok(layer.includes('transform="translate(20 0)"'));
  assert.ok(layer.includes('fill="#ff0000"'));
  assert.ok(layer.includes('stroke="#ffffff"'));
  assert.ok(!layer.includes("data-letter-index"));
  assert.ok(!layer.includes("data-letter-tone"));
  assert.ok(!layer.includes("<circle"));
  const full = letteringSvg(options);
  assert.ok(
    full.indexOf('data-letter-shadow="drop"') <
      full.indexOf("data-letter-index"),
  );
  assert.equal(
    letteringSvg(options, 1),
    letteringSvg({ ...options, shadow: undefined }, 1),
  );
  const extrusion = letteringShadowSvg({
    ...options,
    shadow: { ...options.shadow!, type: "extrude", distance: 30 },
  });
  assert.equal((extrusion.match(/<use /g) ?? []).length, 60);
  assert.ok(extrusion.includes('transform="translate(30 0)"'));
  assert.ok(extrusion.includes('transform="translate(0.5 0)"'));
  assert.equal(
    letteringSvg({ ...options, shadow: { ...options.shadow!, distance: 0 } }),
    letteringSvg({ ...options, shadow: undefined }),
  );
  assert.equal(
    (
      letteringShadowSvg({
        ...options,
        shadow: { ...options.shadow!, type: "extrude", distance: 1e9 },
      }).match(/<use /g) ?? []
    ).length,
    60,
  );
  assert.equal(validLetterSettings(options), true);
  for (const shadow of [
    null,
    [],
    { ...options.shadow, type: "blur" },
    { ...options.shadow, distance: 31 },
    { ...options.shadow, distance: -1 },
    { ...options.shadow, angle: NaN },
    { ...options.shadow, angle: 360 },
    { ...options.shadow, color: '"><script>' },
    { ...options.shadow, fontData: [1] },
  ])
    assert.equal(validLetterSettings({ ...settings, shadow }), false);
});

test("static WOFF2 glyphs retain synthetic bold without drawing the disabled outline color", async () => {
  await registerBubbleFont(
    new Uint8Array(
      await readFile(
        "node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2",
      ),
    ),
    "静态测试字形",
  );
  assert.ok(
    outlinedTextRun("WOW", 100, "静态测试字形", true)!.syntheticBold > 0,
  );
  const svg = letteringSvg({
    ...settings,
    text: "WOW",
    family: "静态测试字形",
    bold: true,
    outlineWidth: 0,
  });
  assert.ok(svg.includes("<path"));
  assert.ok(svg.includes('stroke="#24242b"'));
  assert.ok(!svg.includes('stroke="#ffffff"'));
});

test("gradient bounds follow actual shaped glyphs, fixed-layer positions and transforms rather than canvas size", () => {
  const single = { ...settings, text: "甲" };
  const run = outlinedTextRun("甲", single.size, single.family)!;
  const glyph = run.glyphs[0].bounds!;
  const bounds = letteringBounds(single, 0)!;
  assert.ok(
    Math.abs(
      bounds.maxX - bounds.minX - (glyph.maxX - glyph.minX) * run.scale,
    ) < 0.0001,
  );
  assert.ok(
    Math.abs(
      bounds.maxY - bounds.minY - (glyph.maxY - glyph.minY) * run.scale,
    ) < 0.0001,
  );
  assert.deepEqual(
    letteringBounds({
      ...single,
      outlineWidth: 25,
      outerOutlines: [{ color: "#222222", width: 25 }],
    }),
    bounds,
  );
  const moved = letteringBounds({
    ...single,
    offsets: [{ x: 23, y: -17, rotation: 0 }],
  })!;
  assert.ok(Math.abs(moved.minX - bounds.minX - 23) < 0.0001);
  assert.ok(Math.abs(moved.maxY - bounds.maxY + 17) < 0.0001);
  const rotated = letteringBounds({ ...single, rotation: 30 })!;
  assert.notDeepEqual(rotated, bounds);
  assert.equal(letteringBounds({ ...settings, text: "" }), null);
  assert.equal(letteringBounds({ ...settings, text: " " }), null);
});

test("per-glyph gradients vary circle radii with direction, reverse densities, bound geometry and reject unsafe settings", () => {
  const options: LetterOptions = {
    ...settings,
    text: "甲",
    fillMode: "dotGradient",
    toneSpacing: 8,
    toneAngle: 0,
    toneGradientStart: 0,
    toneGradientEnd: 100,
    toneGradientAngle: 90,
  };
  const gradient = letteringGradientDots(options, 0)!;
  assert.ok(gradient.dots.length > 10);
  const column = gradient.dots
    .filter((dot) => dot.x === gradient.dots[0].x)
    .sort((a, b) => a.y - b.y);
  assert.ok(column.at(-1)!.r > column[0].r);
  const reverse = letteringGradientDots(
    { ...options, toneGradientStart: 100, toneGradientEnd: 0 },
    0,
  )!;
  const reversed = new Map(
    reverse.dots.map((dot) => [`${dot.x}/${dot.y}`, dot]),
  );
  for (const dot of gradient.dots.filter(
    (dot) => dot.density > 0 && dot.density < 1,
  )) {
    assert.ok(
      Math.abs(dot.density + reversed.get(`${dot.x}/${dot.y}`)!.density - 1) <
        0.0001,
    );
  }
  const svg = letteringSvg(options);
  assert.ok(svg.includes('data-letter-tone="dotGradient"'));
  assert.ok(!svg.includes("<pattern"));
  assert.ok(!svg.includes('opacity="'));
  assert.deepEqual(
    positions(svg),
    positions(letteringSvg({ ...settings, text: options.text })),
  );
  const dense = letteringGradientDots(
    {
      ...options,
      size: 200,
      text: "W",
      italic: true,
      rotation: 35,
      toneSpacing: 2,
      toneGradientStart: 100,
    },
    0,
  )!;
  assert.ok(dense.dots.length <= 4096);
  assert.ok(dense.step > 2);
  assert.ok(dense.dots.every((dot) => Number.isFinite(dot.r) && dot.r > 0));
  assert.equal(
    letteringGradientDots(
      { ...options, toneGradientStart: 0, toneGradientEnd: 0 },
      0,
    )!.dots.length,
    0,
  );
  assert.ok(
    letteringGradientDots({ ...options, toneSpacing: 0 }, 0)!.step >= 2,
  );
  assert.equal(validLetterSettings(options), true);
  for (const patch of [
    { toneGradientStart: -1 },
    { toneGradientEnd: 101 },
    { toneGradientAngle: 360 },
    { toneGradientAngle: NaN },
  ])
    assert.equal(validLetterSettings({ ...options, ...patch }), false);
});

test("lettering tones use opaque geometry over white glyphs, retain fixed layer coordinates and validate texture controls", () => {
  const dots = letteringSvg({
    ...settings,
    fillMode: "dots",
    toneDensity: 35,
    toneSpacing: 12,
    toneAngle: 45,
  });
  assert.ok(dots.includes("<circle"));
  assert.ok(dots.includes('patternTransform="rotate(45)"'));
  assert.ok(dots.includes('fill="#ffffff"'));
  assert.ok(dots.includes('mask-type="alpha"'));
  assert.ok(!dots.includes('opacity="'));
  assert.deepEqual(positions(dots), positions(letteringSvg(settings)));
  assert.deepEqual(
    positions(letteringSvg({ ...settings, fillMode: "dots" }, 1)),
    [positions(letteringSvg(settings))[1]],
  );
  assert.ok(
    letteringSvg({
      ...settings,
      fillMode: "lines",
      toneDensity: 40,
      toneSpacing: 10,
    }).includes('<rect width="10" height="4" fill="#24242b"'),
  );
  assert.ok(
    letteringSvg({ ...settings, fillMode: "white" }).includes('fill="#ffffff"'),
  );
  assert.equal(
    validLetterSettings({
      ...settings,
      fillMode: "dots",
      toneDensity: 35,
      toneSpacing: 12,
      toneAngle: 45,
    }),
    true,
  );
  for (const patch of [
    { fillMode: "unknown" },
    { toneSpacing: 0 },
    { toneDensity: 101 },
    { toneAngle: NaN },
  ])
    assert.equal(validLetterSettings({ ...settings, ...patch }), false);
});

test("additional lettering outlines accumulate real pixel thickness from outside to inside, preserve glyph layout and disable at zero", () => {
  const outerOutlines = [
    { color: "#bc2222", width: 4 },
    { color: "#2266cc", width: 6 },
  ];
  const plain = letteringSvg(settings);
  const outlined = letteringSvg({ ...settings, outerOutlines });
  assert.deepEqual(positions(outlined), positions(plain));
  assert.ok(
    outlined.indexOf('stroke="#2266cc" stroke-width="320"') <
      outlined.indexOf('stroke="#bc2222" stroke-width="200"'),
  );
  assert.ok(
    outlined.indexOf('stroke="#bc2222" stroke-width="200"') <
      outlined.indexOf('stroke="#ffffff" stroke-width="120"'),
  );
  assert.equal(
    letteringSvg({
      ...settings,
      outerOutlines: [{ color: "#bc2222", width: 0 }],
    }),
    plain,
  );
  assert.ok(
    letteringSvg({ ...settings, outlineGlyphs: false, outerOutlines }).includes(
      'stroke="#2266cc" stroke-width="32"',
    ),
  );
  const { outlineGlyphs, direction, ...legacy } = settings;
  void outlineGlyphs;
  void direction;
  assert.ok(
    letteringSvg({ ...legacy, outerOutlines }).includes(
      'stroke="#bc2222" stroke-width="20"',
    ),
  );
  assert.equal(validLetterSettings({ ...settings, outerOutlines }), true);
  for (const outerOutlines of [
    [{ color: "#222222", width: 26 }],
    [{ color: "red", width: 4 }],
    Array(4).fill({ color: "#222222", width: 4 }),
    [{ color: "#222222", width: NaN }],
    [{ color: "#222222", width: 4, fontData: [1, 2] }],
  ])
    assert.equal(validLetterSettings({ ...settings, outerOutlines }), false);
});
