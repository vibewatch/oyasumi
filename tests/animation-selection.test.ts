import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMotionSelection,
  colorMotionSelection,
  gradientMotionSelection,
  polygonMotionSelection,
  padMotionImage,
} from "../src/lib/animation-selection";

test("transparent padding moves source pixels, all masks and fixed weights together without changing their original bytes", () => {
  const width = 4,
    height = 3;
  const source = Uint8ClampedArray.from(
    { length: width * height * 4 },
    (_, i) => (i % 4 === 3 ? 255 : i * 4),
  );
  const masks = [
    new Uint8ClampedArray([255, 0, 0, 0, 0, 128, 0, 0, 0, 0, 0, 240]),
  ];
  const fixed = new Uint8ClampedArray(width * height).fill(73);
  const snapshot = source.slice();
  const padded = padMotionImage(source, masks, fixed, width, height, 2);
  for (let y = 0; y < height; y++) {
    assert.deepEqual(
      padded.source.slice(
        ((y + 2) * padded.width + 2) * 4,
        ((y + 2) * padded.width + 6) * 4,
      ),
      source.slice(y * width * 4, (y + 1) * width * 4),
    );
    assert.deepEqual(
      padded.masks[0].slice(
        (y + 2) * padded.width + 2,
        (y + 2) * padded.width + 6,
      ),
      masks[0].slice(y * width, (y + 1) * width),
    );
  }
  assert.ok(
    padded.source.slice(0, padded.width * 2 * 4).every((value) => value === 0),
  );
  assert.equal(padded.fixed[2 * padded.width + 2], 73);
  assert.equal(padded.fixed[0], 0);
  assert.deepEqual(source, snapshot);
  assert.throws(
    () => padMotionImage(source, masks, fixed, 2048, height, 1),
    /2048/,
  );
});

test("color selection distinguishes connected components, near colors and alpha without wrapping rows", () => {
  const colors = [
    [255, 0, 0, 255],
    [255, 0, 0, 255],
    [0, 0, 255, 255],
    [255, 0, 0, 255],
    [0, 0, 255, 255],
    [250, 0, 0, 255],
    [0, 0, 255, 255],
    [255, 0, 0, 255],
    [255, 0, 0, 127],
    [0, 99, 0, 0],
    [200, 0, 0, 0],
    [255, 0, 0, 255],
  ];
  const source = new Uint8ClampedArray(colors.flat());
  const selected = (mask: Uint8ClampedArray) =>
    [...mask].flatMap((value, i) => (value ? [i] : []));
  assert.deepEqual(
    selected(colorMotionSelection(source, 4, 3, [0, 0], 0, true)),
    [0, 1],
  );
  assert.deepEqual(
    selected(colorMotionSelection(source, 4, 3, [0, 0], 5, true)),
    [0, 1, 5],
  );
  assert.deepEqual(
    selected(colorMotionSelection(source, 4, 3, [0, 0], 0, false)),
    [0, 1, 3, 7, 11],
  );
  assert.deepEqual(
    selected(colorMotionSelection(source, 4, 3, [1, 2], 0, true)),
    [9, 10],
  );
  assert.deepEqual(
    selected(colorMotionSelection(source, 4, 3, [-1, 0], 255, true)),
    [],
  );
  assert.deepEqual(source, new Uint8ClampedArray(colors.flat()));
});

test("clipped concave lasso fills exact pixel centers and painted/fixed/erased selections preserve unrelated pixels", () => {
  const selection = polygonMotionSelection(6, 6, [
    [-2, -2],
    [6, -2],
    [6, 2],
    [2, 2],
    [2, 6],
    [-2, 6],
  ]);
  assert.deepEqual(
    Array.from(
      { length: 6 },
      (_, y) => [...selection.slice(y * 6, y * 6 + 6)].filter(Boolean).length,
    ),
    [6, 6, 2, 2, 2, 2],
  );
  const masks = [
    new Uint8ClampedArray(36).fill(20),
    new Uint8ClampedArray(36).fill(70),
  ];
  const fixed = new Uint8ClampedArray(36).fill(120);
  applyMotionSelection(masks, fixed, 0, "region", selection);
  assert.deepEqual([masks[0][0], masks[1][0], fixed[0]], [255, 0, 0]);
  assert.deepEqual([masks[0][35], masks[1][35], fixed[35]], [20, 70, 120]);
  applyMotionSelection(masks, fixed, 0, "fixed", selection);
  assert.equal(fixed[0], 255);
  assert.equal(masks[0][0], 255);
  applyMotionSelection(masks, fixed, 0, "erase", selection);
  assert.deepEqual([masks[0][0], masks[1][0], fixed[0]], [0, 0, 0]);
  assert.deepEqual([masks[0][35], masks[1][35], fixed[35]], [20, 70, 120]);
});

test("root-to-tip gradients modulate only existing target weights, clamp both ends and ignore degenerate gestures", () => {
  const gradient = gradientMotionSelection(5, 2, [0, 0], [4, 0])!;
  assert.deepEqual([...gradient.slice(0, 5)], [32, 96, 159, 223, 255]);
  const masks = [
    new Uint8ClampedArray(10).fill(128),
    new Uint8ClampedArray(10).fill(73),
  ];
  const fixed = new Uint8ClampedArray(10).fill(190);
  applyMotionSelection(masks, fixed, 0, "region", gradient, true);
  assert.deepEqual([...masks[0].slice(0, 5)], [16, 48, 80, 112, 128]);
  assert.ok(masks[1].every((value) => value === 73));
  assert.ok(fixed.every((value) => value === 190));
  applyMotionSelection(masks, fixed, 0, "fixed", gradient, true);
  assert.deepEqual([...fixed.slice(0, 5)], [24, 72, 118, 166, 190]);
  assert.equal(gradientMotionSelection(5, 2, [1, 1], [1, 1]), null);
  const reversed = gradientMotionSelection(5, 2, [4, 0], [0, 0])!;
  assert.deepEqual([...reversed.slice(0, 5)], [223, 159, 96, 32, 0]);
});

test("overlapping selections add independent region coverage without erasing other colors or fixed weights", () => {
  const masks = [
    new Uint8ClampedArray([128, 0]),
    new Uint8ClampedArray([200, 90]),
  ];
  const fixed = new Uint8ClampedArray([73, 100]);
  applyMotionSelection(
    masks,
    fixed,
    0,
    "region",
    new Uint8ClampedArray([255, 0]),
    false,
    true,
  );
  assert.deepEqual([...masks[0]], [255, 0]);
  assert.deepEqual([...masks[1]], [200, 90]);
  assert.deepEqual([...fixed], [73, 100]);
  applyMotionSelection(
    masks,
    fixed,
    0,
    "erase",
    new Uint8ClampedArray([255, 0]),
    false,
    true,
  );
  assert.deepEqual([...masks[0]], [0, 0]);
  assert.deepEqual([...masks[1]], [0, 90]);
  assert.deepEqual([...fixed], [0, 100]);
});
