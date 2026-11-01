import test from "node:test";
import assert from "node:assert/strict";
import { bakeMotionMasks, packMotionMasks } from "../src/lib/animation-masks";
import {
  validMotionLayer,
  validParents,
  renderMotion,
  stepSpring,
  limitSpring,
  motionPatterns,
  motionOffset,
  defaultMotionSettings,
  validMotionSettings,
  mouseGazeTarget,
  automaticGaze,
  type MotionLayer,
} from "../src/lib/animation";

const still: MotionLayer = {
  pattern: "Still",
  amplitude: 0,
  speed: 1,
  direction: 0,
};

test("baked masks propagate child coverage to ancestors without modifying editable masks", () => {
  const raw = [
    new Uint8ClampedArray([255, 0, 0]),
    new Uint8ClampedArray([0, 128, 0]),
    new Uint8ClampedArray([0, 0, 255]),
  ];
  const snapshot = raw.map((mask) => mask.slice());
  const layers = [still, { ...still, parent: 0 }, { ...still, parent: 1 }];
  const masks = bakeMotionMasks(raw, layers, 3, 1);
  assert.deepEqual([...masks[0]], [255, 128, 255]);
  assert.deepEqual([...masks[1]], [0, 128, 255]);
  assert.deepEqual(raw, snapshot);
  assert.equal(
    validParents([
      { ...still, parent: 1 },
      { ...still, parent: 0 },
    ]),
    false,
  );
  assert.throws(
    () =>
      bakeMotionMasks(
        raw,
        [{ ...still, parent: 2 }, still, { ...still, parent: 0 }],
        3,
        1,
      ),
    /循环/,
  );
});

test("feathering expands coverage while pin masks suppress even inherited and blurred motion", () => {
  const raw = new Uint8ClampedArray(17 * 17);
  raw[8 * 17 + 8] = 255;
  const fixed = new Uint8ClampedArray(raw.length);
  fixed[8 * 17 + 8] = 255;
  const feathered = bakeMotionMasks([raw], [{ ...still, blur: 4 }], 17, 17)[0];
  const outward = bakeMotionMasks(
    [raw],
    [{ ...still, blur: 4, outward: true }],
    17,
    17,
  )[0];
  assert.ok(feathered[8 * 17 + 9] > 0);
  assert.ok(outward[8 * 17 + 8] > feathered[8 * 17 + 8]);
  const pinned = bakeMotionMasks(
    [raw],
    [{ ...still, blur: 4, outward: true }],
    17,
    17,
    fixed,
  )[0];
  assert.equal(pinned[8 * 17 + 8], 0);
  assert.equal(pinned[8 * 17 + 9], outward[8 * 17 + 9]);
  assert.equal(raw[8 * 17 + 8], 255);
});

test("RGB packing keeps independent weights, full alpha and original arrays", () => {
  const masks = Array.from(
    { length: 9 },
    (_, i) => new Uint8ClampedArray([i * 20, 255 - i * 20]),
  );
  const packed = packMotionMasks(masks);
  for (let layer = 0; layer < 9; layer++) {
    assert.equal(packed[Math.floor(layer / 3)][layer % 3], masks[layer][0]);
    assert.equal(
      packed[Math.floor(layer / 3)][4 + (layer % 3)],
      masks[layer][1],
    );
  }
  assert.ok(packed.every((bytes) => bytes[3] === 255 && bytes[7] === 255));
  assert.throws(() => packMotionMasks(masks.slice(0, 3)), /九张/);
});

test("muting keeps editable coverage and inherited parent motion while stopping every displacement of the muted region", () => {
  const raw = [
    new Uint8ClampedArray([0, 0, 0]),
    new Uint8ClampedArray([255, 128, 64]),
  ];
  const layers = [
    still,
    { ...still, name: "眼睛 <&>", parent: 0, muted: true },
  ];
  const weights = bakeMotionMasks(raw, layers, 3, 1);
  assert.deepEqual([...weights[0]], [255, 128, 64]);
  assert.deepEqual([...weights[1]], [0, 0, 0]);
  assert.deepEqual([...raw[1]], [255, 128, 64]);
  const source = new Uint8ClampedArray([
    30, 20, 10, 255, 60, 50, 40, 255, 90, 80, 70, 255,
  ]);
  const output = new Uint8ClampedArray(source.length);
  renderMotion(source, weights, layers, 3, 1, 0, output, {
    offsets: [
      [0, 0],
      [3, 0],
    ],
    gaze: [1, 0],
  });
  assert.deepEqual(output, source);
  assert.equal(validMotionLayer(layers[1]), true);
  assert.equal(validMotionLayer({ ...still, muted: "yes" }), false);
});

test("fixed feathering preserves the pinned core, smoothly protects its surroundings and suppresses inherited motion without changing editable masks", () => {
  const width = 31,
    height = 25;
  const raw = [
    new Uint8ClampedArray(width * height),
    new Uint8ClampedArray(width * height).fill(255),
  ];
  const fixed = new Uint8ClampedArray(width * height);
  for (let y = 10; y < 15; y++) fixed.fill(255, y * width + 13, y * width + 18);
  const snapshot = fixed.slice();
  const layers = [still, { ...still, parent: 0 }];
  const hard = bakeMotionMasks(raw, layers, width, height, fixed);
  const soft = bakeMotionMasks(raw, layers, width, height, fixed, 6);
  for (const mask of soft) {
    assert.equal(mask[12 * width + 15], 0);
    assert.ok(mask[12 * width + 18] > 0 && mask[12 * width + 18] < 255);
    assert.equal(mask[0], 255);
  }
  assert.deepEqual(hard, bakeMotionMasks(raw, layers, width, height, fixed, 0));
  assert.deepEqual(fixed, snapshot);
  assert.ok(raw[0].every((value) => value === 0));
  assert.ok(raw[1].every((value) => value === 255));
  assert.throws(() => bakeMotionMasks(raw, layers, width, height, fixed, NaN));
});

test("phase, pivot locking, gaze and zero-amplitude physics participate in reference rendering", () => {
  const source = new Uint8ClampedArray(
    Array.from({ length: 16 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i * 3)),
  );
  const masks = [new Uint8ClampedArray(16).fill(255)];
  const gaze = new Uint8ClampedArray(source.length),
    locked = new Uint8ClampedArray(source.length);
  renderMotion(source, masks, [{ ...still, gaze: 4 }], 16, 1, 0, gaze, {
    gaze: [1, 0],
  });
  assert.notDeepEqual(gaze, source);
  renderMotion(
    source,
    masks,
    [{ ...still, pivot: [0.5, 0], root: 10 }],
    16,
    1,
    0,
    locked,
    { offsets: [[4, 0]] },
  );
  assert.deepEqual(locked.slice(8 * 4, 9 * 4), source.slice(8 * 4, 9 * 4));
  assert.notDeepEqual(locked, source);
  const phase = new Uint8ClampedArray(source.length);
  renderMotion(
    source,
    masks,
    [{ ...still, pattern: "Shake", amplitude: 4, phase: 0.17 }],
    16,
    1,
    0,
    phase,
  );
  assert.notDeepEqual(phase, source);
  assert.equal(validMotionLayer({ ...still, pivot: [NaN, 0] }), false);
  assert.equal(validMotionLayer({ ...still, blur: -1 }), false);
  assert.equal(validMotionLayer({ ...still, parent: 1.5 }), false);
  assert.equal(
    validMotionLayer({ ...still, physics: 1, gaze: -20, pivot: [0.2, 0.8] }),
    true,
  );
});

test("spring substeps are frame-rate independent, oscillate and settle without runaway deltas", () => {
  const layer = { ...still, physics: 1, stiffness: 80, damping: 8 };
  const a = { x: 20, y: -10, vx: 0, vy: 0 },
    b = { ...a };
  let crossed = false;
  for (let i = 0; i < 180; i++) {
    stepSpring(a, layer, 1 / 60);
    crossed ||= a.x < 0;
  }
  for (let i = 0; i < 360; i++) stepSpring(b, layer, 1 / 120);
  assert.ok(crossed);
  assert.ok(Math.abs(a.x) < 0.001 && Math.abs(a.y) < 0.001);
  assert.ok(Math.abs(a.x - b.x) < 1e-10);
  stepSpring(a, layer, 999);
  assert.ok(Object.values(a).every(Number.isFinite));
});

test("physical displacement bounds preserve direction and tangential velocity, remove outward momentum, settle and disable cleanly", () => {
  const state = { x: 30, y: 40, vx: 13, vy: 9 };
  const legacy = { ...state };
  limitSpring(legacy);
  assert.deepEqual(legacy, state);
  limitSpring(state, 10);
  assert.deepEqual([state.x, state.y], [6, 8]);
  assert.ok(Math.abs(state.vx * 0.6 + state.vy * 0.8) < 1e-12);
  assert.ok(Math.abs(state.vx * -0.8 + state.vy * 0.6 + 5) < 1e-12);
  const layer = { ...still, physics: 1, stiffness: 80, damping: 8 };
  const pushed = { x: 0, y: 0, vx: 0, vy: 0 };
  for (let i = 0; i < 30; i++) {
    stepSpring(pushed, layer, 1 / 60, [3000, -1500], 2);
    assert.ok(Math.hypot(pushed.x, pushed.y) <= 2 + 1e-12);
  }
  assert.ok(pushed.x < 0 && pushed.y > 0);
  for (let i = 0; i < 240; i++) stepSpring(pushed, layer, 1 / 60, [0, 0], 2);
  assert.ok(Math.hypot(pushed.x, pushed.y) < 0.001);
  stepSpring(pushed, layer, 0.1, [3000, 3000], 0);
  assert.deepEqual(pushed, { x: 0, y: 0, vx: 0, vy: 0 });
});

test("movement acceleration drives enabled springs opposite to motion with the same substeps and settles after movement stops", () => {
  const layer = { ...still, physics: 1, stiffness: 80, damping: 8 };
  const a = { x: 0, y: 0, vx: 0, vy: 0 },
    b = { ...a };
  for (let i = 0; i < 30; i++) stepSpring(a, layer, 1 / 60, [120, -60]);
  for (let i = 0; i < 60; i++) stepSpring(b, layer, 1 / 120, [120, -60]);
  assert.deepEqual(a, b);
  assert.ok(a.x < 0 && a.y > 0);
  assert.ok(Math.abs(a.y + a.x / 2) < 1e-10);
  for (let i = 0; i < 240; i++) stepSpring(a, layer, 1 / 60);
  assert.ok(Math.hypot(a.x, a.y) < 0.001);
  stepSpring(b, { ...layer, physics: 0 }, 1 / 60, [120, -60]);
  assert.deepEqual(b, { x: 0, y: 0, vx: 0, vy: 0 });
  assert.equal(
    validMotionSettings({ ...defaultMotionSettings, inertia: -1 }),
    false,
  );
  assert.equal(
    validMotionSettings({ ...defaultMotionSettings, inertia: Infinity }),
    false,
  );
});

test("loop synchronization aligns every temporal harmonic without discontinuities at the seam in either direction", () => {
  const length = 2.5,
    multiplier = 1.7,
    phase = 0.173 * Math.PI * 2;
  for (const speed of [0.2, 1.37, 6])
    for (const direction of [-1, 1])
      for (const pattern of motionPatterns) {
        const period = length * multiplier * speed;
        const at = (seconds: number) =>
          motionOffset(
            pattern,
            seconds * multiplier * speed * direction,
            0.31,
            -0.27,
            period,
            phase,
          );
        for (const time of [0, 0.31, 1.7])
          at(time).forEach((value, i) =>
            assert.ok(
              Math.abs(value - at(time + length)[i]) < 1e-10,
              `${pattern} must repeat`,
            ),
          );
        at(length - 1e-8).forEach((value, i) =>
          assert.ok(
            Math.abs(value - at(length + 1e-8)[i]) < 0.0001,
            `${pattern} must not jump at the seam`,
          ),
        );
      }
  assert.notDeepEqual(
    motionOffset("Underwater", 0.31, 0.31, -0.27),
    motionOffset("Underwater", 2.81, 0.31, -0.27),
  );
});

test("global controls scale all movement, freeze procedural time and reverse without changing legacy timing", () => {
  const width = 32,
    height = 16;
  const source = Uint8ClampedArray.from(
    { length: width * height * 4 },
    (_, i) => (i % 4 === 3 ? 255 : (i * 13) % 256),
  );
  const masks = [new Uint8ClampedArray(width * height).fill(255)];
  const layer = {
    ...still,
    pattern: "Bounce",
    amplitude: 7.7,
    phase: 0.173,
    gaze: 3,
  };
  const draw = (time: number, patch = {}, current = layer, dynamics = {}) => {
    const output = new Uint8ClampedArray(source.length);
    renderMotion(
      source,
      masks,
      [current],
      width,
      height,
      time,
      output,
      dynamics,
      { ...defaultMotionSettings, ...patch },
    );
    return output;
  };
  assert.deepEqual(
    draw(0.7, { strength: 0 }, layer, { offsets: [[8, 0]], gaze: [1, 0] }),
    source,
  );
  assert.deepEqual(draw(0.31, { timeScale: 2 }), draw(0.62));
  assert.deepEqual(draw(0.31, { timeScale: 0 }), draw(8, { timeScale: 0 }));
  assert.notDeepEqual(draw(0.31, { timeScale: 0 }), source);
  assert.deepEqual(draw(0.31, {}, { ...layer, reverse: true }), draw(-0.31));
  assert.deepEqual(
    draw(0.7, { strength: 0.5 }, layer, { offsets: [[8, 0]], gaze: [1, 0] }),
    draw(
      0.7,
      {},
      { ...layer, amplitude: layer.amplitude / 2, gaze: layer.gaze / 2 },
      { offsets: [[4, 0]], gaze: [1, 0] },
    ),
  );
  assert.deepEqual(
    draw(0, { loopSync: true, loopLength: 1.5, timeScale: 1.7 }),
    draw(1.5, { loopSync: true, loopLength: 1.5, timeScale: 1.7 }),
  );
  for (let time = -40; time < 0; time += 0.37)
    assert.ok(
      Math.hypot(...motionOffset("Spring", time, 0, 0)) <= Math.hypot(0.6, 0.3),
    );
});

test("continuous spin rotates non-square images around pixel-space pivots at zero amplitude, reverses and completes a full turn", () => {
  const width = 16,
    height = 12;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      source.set([x * 12, y * 18, 100, 255], (y * width + x) * 4);
  const layer = { ...still, pattern: "Spin" };
  const mask = new Uint8ClampedArray(width * height).fill(255);
  const output = new Uint8ClampedArray(source.length);
  const pixel = (bytes: Uint8ClampedArray, x: number, y: number) =>
    bytes.slice((y * width + x) * 4, (y * width + x + 1) * 4);
  renderMotion(source, [mask], [layer], width, height, Math.PI / 2, output);
  assert.deepEqual(pixel(output, 11, 6), pixel(source, 8, 3));
  assert.deepEqual([...pixel(output, 1, 1)], [0, 0, 0, 0]);
  renderMotion(
    source,
    [mask],
    [{ ...layer, reverse: true }],
    width,
    height,
    Math.PI / 2,
    output,
  );
  assert.deepEqual(pixel(output, 11, 6), pixel(source, 8, 9));
  renderMotion(
    source,
    [mask],
    [{ ...layer, pivot: [0.25, 0.25] }],
    width,
    height,
    Math.PI / 2,
    output,
  );
  assert.deepEqual(pixel(output, 7, 3), pixel(source, 4, 0));
  renderMotion(source, [mask], [layer], width, height, Math.PI * 2, output);
  assert.deepEqual(output, source);
  const fixed = new Uint8ClampedArray(width * height);
  fixed[6 * width + 11] = 255;
  renderMotion(
    source,
    bakeMotionMasks([mask], [layer], width, height, fixed),
    [layer],
    width,
    height,
    Math.PI / 2,
    output,
  );
  assert.deepEqual(pixel(output, 11, 6), pixel(source, 11, 6));
});

test("gaze respects legacy normalization, pixel-space centers and radial distance, automatic clocks and disabled mode", () => {
  assert.deepEqual(
    mouseGazeTarget([32, 24], 32, 24, defaultMotionSettings),
    [1, 1],
  );
  const settings = {
    ...defaultMotionSettings,
    lookCenter: [0.25, 0.5] as [number, number],
    lookRange: 8,
  };
  assert.deepEqual(mouseGazeTarget([12, 12], 32, 24, settings), [0.5, 0]);
  assert.deepEqual(mouseGazeTarget([16, 12], 32, 24, settings), [1, 0]);
  const diagonal = mouseGazeTarget([24, 28], 32, 24, settings);
  assert.ok(Math.abs(Math.hypot(...diagonal) - 1) < 1e-12);
  assert.deepEqual(
    mouseGazeTarget([16, 12], 32, 24, { ...settings, lookMode: "off" }),
    [0, 0],
  );
  const auto = {
    ...settings,
    lookMode: "auto" as const,
    loopSync: true,
    loopLength: 2,
  };
  const target = automaticGaze(0.5, auto);
  assert.ok(Math.abs(target[0] - 0.5) < 1e-12);
  assert.ok(Math.abs(target[1] - 0.2) < 1e-12);
  automaticGaze(2.5, auto).forEach((value, axis) =>
    assert.ok(Math.abs(value - target[axis]) < 1e-12),
  );
  assert.deepEqual(automaticGaze(0.5, defaultMotionSettings), [0, 0]);
  assert.deepEqual(automaticGaze(0.5, { ...auto, timeScale: 0 }), [0, 0]);
});

test("playback settings reject malformed clocks without rejecting legacy layer settings", () => {
  assert.ok(validMotionSettings(defaultMotionSettings));
  for (const patch of [
    { strength: NaN },
    { timeScale: -1 },
    { loopSync: "true" },
    { loopLength: 0 },
    { loopLength: 0.6 },
    { loopLength: 31 },
    { overlay: -0.1 },
    { overlay: 1.1 },
    { overlay: NaN },
    { overlayMode: "unknown" },
    { dimOthers: 1 },
    { bg: "url" },
    { bgColor: "url(https://example.com)" },
    { bgColor: "#fff" },
    { pixelArt: "true" },
    { lookMode: "unknown" },
    { lookCenter: [0.5, NaN] },
    { lookCenter: [0.5, 0.5, 0.5] },
    { lookRange: 0 },
    { lookRange: Infinity },
    { maxOffset: -1 },
    { maxOffset: Infinity },
    { maxOffset: 2049 },
  ])
    assert.equal(
      validMotionSettings({ ...defaultMotionSettings, ...patch }),
      false,
    );
  assert.equal(validMotionSettings(null), false);
  assert.equal(validMotionSettings({ strength: 1 }), false);
  assert.ok(validMotionLayer(still));
  assert.ok(validMotionLayer({ ...still, reverse: true }));
  assert.equal(validMotionLayer({ ...still, reverse: "true" }), false);
});
