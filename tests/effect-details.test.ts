import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultEffectLayer,
  initialEffectSettings,
  effectDimensions,
  effectSvg,
  mutateEffect,
  validEffectSettings,
} from "../src/lib/effect-project";
import { effectPatterns, patternMarkup } from "../src/lib/effect-patterns";
import {
  clipQuadratic,
  effectFade,
  segmentInside,
} from "../src/lib/effect-detail";
import { effectMarkup, effectTypes } from "../src/lib/graphics";
import { flowingEffect, radialEffect } from "../src/lib/effect-lines";

test("advanced effects are deterministic and finite across all types, outside centers and rotated aspect ratios", () => {
  for (const type of effectTypes) {
    const layer = {
      ...defaultEffectLayer,
      type,
      angle: 137,
      passes: 4,
      curve: true,
      radius: 32,
      count: 40,
    };
    const markup = effectMarkup(layer, -80, 260, 320, 160);
    assert.equal(markup, effectMarkup(layer, -80, 260, 320, 160));
    assert.ok(!/NaN|Infinity|undefined/.test(markup), type);
    assert.ok(markup.length > 100, type);
    assert.equal(
      effectMarkup({ ...layer, visible: false }, 0, 0, 320, 160),
      "",
    );
    if (type.startsWith("Woven") || type === "Radial weave") {
      assert.ok(markup.includes("Q"), type);
      assert.ok(!/fill="(?:white|#fff(?:fff)?)"/.test(markup), type);
    }
  }
  const normal = effectMarkup(defaultEffectLayer, 120, 80, 320, 160);
  assert.notEqual(
    normal,
    effectMarkup(
      { ...defaultEffectLayer, clustering: 1, aspect: 2, jitter: 1 },
      120,
      80,
      320,
      160,
    ),
  );
});

function paths(markup: string) {
  return [...markup.matchAll(/<path d="M([^"]+)Z"/g)].map((match) =>
    match[1].split("L").map((point) => point.split(",").map(Number)),
  );
}

test("focus rays reach beyond the viewport at extreme aspect ratios and Urchin rings remain finite", () => {
  const layer = {
    ...defaultEffectLayer,
    quantity: 24,
    radius: 10,
    angleJitter: 0,
    weightJitter: 0,
    radiusJitter: 0,
  };
  for (const aspect of [0.2, 1, 3]) {
    const rays = paths(radialEffect({ ...layer, aspect }, 160, 80, 320, 160));
    assert.equal(rays.length, 24);
    for (const ray of rays) {
      const x = (ray[16][0] + ray[17][0]) / 2,
        y = (ray[16][1] + ray[17][1]) / 2;
      assert.ok(x < 0 || x > 320 || y < 0 || y > 160);
    }
  }
  const rings = paths(
    radialEffect(
      { ...layer, type: "Urchin", rings: 3, lineLength: 0.3 },
      160,
      80,
      320,
      160,
    ),
  );
  assert.equal(rings.length, 72);
  assert.ok(rings.flat().every(([x, y]) => Math.hypot(x - 160, y - 80) < 150));
});

test("curved speed lines follow circles around their own center instead of merely bending horizontal strokes", () => {
  const curves = paths(
    flowingEffect(
      { ...defaultEffectLayer, type: "Curved speed", quantity: 5 },
      -100,
      220,
      320,
      160,
    ),
  );
  assert.equal(curves.length, 5);
  for (const curve of curves) {
    const radii = Array.from({ length: curve.length / 2 }, (_, index) => {
      const a = curve[index],
        b = curve[curve.length - 1 - index];
      return Math.hypot((a[0] + b[0]) / 2 + 100, (a[1] + b[1]) / 2 - 220);
    });
    assert.ok(Math.max(...radii) - Math.min(...radii) < 1e-8);
  }
  const focused = { ...defaultEffectLayer, centerX: -50, centerY: 400 };
  assert.equal(
    effectMarkup(focused, 0, 0, 320, 160),
    effectMarkup(focused, 1000, -1000, 320, 160),
  );
});

test("patterns have distinct seeded-independent geometry and rotate the tiling instead of its viewport", () => {
  const results = effectPatterns.map(([id]) =>
    patternMarkup("safe", id, 40, 2, "#123456", 320, 160, 47),
  );
  assert.equal(new Set(results).size, effectPatterns.length);
  for (const markup of results) {
    assert.ok(markup.includes('patternTransform="rotate(47)"'));
    assert.ok(
      markup.endsWith(
        'width="320" height="160" fill="url(#effect-pattern-safe)"/>',
      ),
    );
  }
});

test("convex line clipping finds the exact portion covered by upper woven bundles", () => {
  const box: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.deepEqual(segmentInside([-5, 5], [15, 5], box), [0.25, 0.75]);
  assert.deepEqual(segmentInside([5, -5], [5, 15], box), [0.25, 0.75]);
  assert.deepEqual(segmentInside([1, 1], [9, 9], box), [0, 1]);
  assert.equal(segmentInside([-2, 0], [-1, 8], box), null);
  assert.equal(segmentInside([-5, -1], [15, -1], box), null);
});

test("gradient controls move the density midpoint and can disable fading without changing ink opacity", () => {
  assert.equal(effectFade(0, defaultEffectLayer), 1);
  assert.equal(effectFade(1, defaultEffectLayer), 0);
  assert.ok(
    Math.abs(effectFade(0.2, { ...defaultEffectLayer, fadeMid: 0.2 }) - 0.5) <
      1e-8,
  );
  assert.equal(effectFade(0.99, { ...defaultEffectLayer, fadeStrength: 0 }), 1);
  for (let i = 0; i <= 20; i++)
    assert.ok(
      Number.isFinite(
        effectFade(i / 20, {
          ...defaultEffectLayer,
          fadeStart: 1,
          fadeEnd: 0,
          fadeMid: 1,
        }),
      ),
    );
  const inside = paths(
    flowingEffect(
      { ...defaultEffectLayer, type: "Wind", radius: 0, quantity: 50 },
      160,
      80,
      320,
      160,
    ),
  );
  assert.ok(
    inside.flat().some(([x, y]) => x > 10 && x < 310 && y > 10 && y < 150),
  );
});

test("quadratic clipping preserves exact visible curves outside overlapping convex obstacles", () => {
  const box: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.equal(
    clipQuadratic([-5, 5], [5, 5], [15, 5], [box]),
    "M-5,5Q-2.5,5 0,5M10,5Q12.5,5 15,5",
  );
  assert.equal(clipQuadratic([1, 1], [4, 9], [9, 1], [box]), "");
  assert.equal(
    clipQuadratic([-5, 5], [5, 15], [15, 5], [box]),
    "M-5,5Q-2.5,7.5 0,8.75M10,8.75Q12.5,7.5 15,5",
  );
  const above = clipQuadratic([-5, 5], [5, -15], [15, 5], [box]);
  assert.equal(above, "M-5,5Q5,-15 15,5");
  const overlapping: [number, number][] = [
    [8, 0],
    [20, 0],
    [20, 10],
    [8, 10],
  ];
  assert.equal(
    clipQuadratic([-5, 5], [5, 5], [15, 5], [box, overlapping]),
    "M-5,5Q-2.5,5 0,5",
  );
  const tangent = clipQuadratic([-5, -5], [5, 5], [15, -5], [box]);
  assert.equal(tangent, "M-5,-5Q5,5 15,-5");
});

test("effect projects preserve ordering, hide layers, validate optional controls and reproduce zero-strength variants", () => {
  const project = structuredClone(initialEffectSettings);
  project.layers.push({ ...defaultEffectLayer, id: "upper", type: "Hearts" });
  project.format = "Custom";
  project.customWidth = 1234;
  project.customHeight = 432;
  assert.equal(validEffectSettings(project), true);
  assert.deepEqual(effectDimensions(project), [1234, 432]);
  const svg = effectSvg(project);
  project.layers[1].visible = false;
  assert.notEqual(effectSvg(project), svg);
  assert.deepEqual(
    mutateEffect(project.layers[0], "ignored", 0, true),
    project.layers[0],
  );
  const base = structuredClone(defaultEffectLayer);
  const variant = mutateEffect(base, "variety", 100, true);
  assert.deepEqual(variant, mutateEffect(base, "variety", 100, true));
  assert.notDeepEqual(variant, base);
  assert.equal(mutateEffect(base, "variety", 100, true, true).seed, base.seed);
  assert.deepEqual(base, defaultEffectLayer);
  assert.ok(validEffectSettings({ ...project, layers: [variant] }));
  for (const bad of [
    { ...project, layers: [] },
    { ...project, layers: [base, base] },
    { ...project, customWidth: Infinity },
    { ...project, backgroundColor: 'red"/>' },
    { ...project, layers: [{ ...base, passes: 1.1 }] },
    { ...project, layers: [{ ...base, id: '"></g>' }] },
    { ...project, layers: [{ ...base, pattern: "unknown" }] },
    { ...project, layers: [{ ...base, visible: "false" }] },
    { ...project, layers: [{ ...base, petals: 5.2 }] },
    { ...project, layers: [{ ...base, lineLength: Infinity }] },
    { ...project, layers: [{ ...base, size: -1 }] },
    { ...project, layers: [{ ...base, outline: "false" }] },
    { ...project, layers: [{ ...base, lineCount: 1.5 }] },
    { ...project, layers: [{ ...base, flowField: "unknown" }] },
    { ...project, layers: [{ ...base, gradientAlongFlow: "true" }] },
    { ...project, layers: [{ ...base, transitionWidth: 0 }] },
    { ...project, layers: [{ ...base, toneJitter: 2 }] },
  ])
    assert.equal(validEffectSettings(bad), false);
});

test("per-type controls affect curves, glyph contours and deterministic clustered noise without mutating their source", () => {
  for (const [type, patch] of [
    ["Wind", { curvature: -0.8, taper: 1, lineLength: 1.8 }],
    ["Flowers", { petals: 9, outline: true, size: 25 }],
    ["Snow", { petals: 9, size: 25 }],
    ["Grain", { clustering: 1, sizeJitter: 0 }],
    ["Bubbles", { white: true }],
    ["Halftone", { toneJitter: 1 }],
    ["Line tone", { lineWave: 0.9, weightJitter: 0.7 }],
    [
      "Gradient",
      { startDensity: 0.1, endDensity: 0.9, gradientDirection: -45 },
    ],
    ["Checker", { pattern: "flower", seed: "different-flowers" }],
  ] as const) {
    const base = { ...defaultEffectLayer, type, count: 40 };
    const original = effectMarkup(base, 100, 65, 200, 130);
    const changed = effectMarkup({ ...base, ...patch }, 100, 65, 200, 130);
    assert.notEqual(changed, original, type);
    assert.equal(effectMarkup(base, 100, 65, 200, 130), original);
  }
  const flower = { ...defaultEffectLayer, type: "Checker", pattern: "flower" };
  assert.notEqual(
    effectMarkup(flower, 100, 65, 200, 130),
    effectMarkup({ ...flower, seed: "different" }, 100, 65, 200, 130),
  );
});

test("woven bundles follow segmented fields, retain real center holes and expose independent structure controls", () => {
  const layer = {
    ...defaultEffectLayer,
    type: "Woven",
    count: 16,
    curve: true,
  };
  const original = effectMarkup(layer, 80, 60, 160, 120);
  for (const patch of [
    { flowField: "radial", innerGap: 25 },
    { flowField: "ring", innerGap: 25 },
    { bundleLength: 0.6, segmentLength: 10 },
    { bundleSize: 64, lineCount: 3, lineGap: 12 },
    { hatchAngle: 55, crossingAngle: 25 },
    { flowScale: 20, lineWave: 0.8, weightJitter: 0.6 },
    { mura: 0.9, coverage: 0.5 },
    { clearance: 12 },
  ]) {
    const markup = effectMarkup({ ...layer, ...patch }, 80, 60, 160, 120);
    assert.notEqual(markup, original);
    assert.ok(!/NaN|Infinity|undefined/.test(markup));
    assert.ok(!/fill="(?:white|#fff(?:fff)?)"/.test(markup));
    assert.ok(
      validEffectSettings({
        ...initialEffectSettings,
        layers: [{ ...layer, ...patch }],
      }),
    );
  }
  assert.equal(effectMarkup(layer, 80, 60, 160, 120), original);
  const empty = effectMarkup({ ...layer, coverage: 0 }, 80, 60, 160, 120);
  assert.ok(!empty.includes('stroke="'));
});
