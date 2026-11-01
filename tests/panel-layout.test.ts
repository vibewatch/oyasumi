import test from "node:test";
import assert from "node:assert/strict";
import {
  generatePanelSkeleton,
  layoutPanels,
  mutatePanelSkeleton,
  panelCount,
  type PanelSkeleton,
} from "../src/lib/panel-layout";
import { panelSvg } from "../src/lib/graphics";

const options = {
  count: 8,
  rows: 3,
  gap: 12,
  slant: 80,
  seed: "panel-test",
  width: 565,
  height: 800,
  bleed: 0,
  split: 50,
  primary: 50,
};
function area(points: [number, number][]) {
  return (
    Math.abs(
      points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length];
        return sum + p[0] * q[1] - q[0] * p[1];
      }, 0),
    ) / 2
  );
}
function topology(node: PanelSkeleton): string {
  return node.kind === "panel"
    ? "p"
    : `${node.axis}(${topology(node.first)},${topology(node.second)})`;
}

test("panel skeletons preserve counts and convex finite page partitions across seeds, formats and dense layouts", () => {
  for (let seed = 0; seed < 24; seed++)
    for (const [width, height] of [
      [565, 800],
      [800, 800],
      [600, 750],
    ])
      for (const count of [1, 6, 12]) {
        const tree = generatePanelSkeleton({
          ...options,
          count,
          rows: Math.min(count, 3),
          seed: String(seed),
        });
        const panels = layoutPanels(tree, width, height, 0);
        assert.equal(panelCount(tree), count);
        assert.equal(panels.length, count);
        assert.ok(
          Math.abs(
            panels.reduce((sum, panel) => sum + area(panel.shape!), 0) -
              (width - 60) * (height - 60),
          ) < 1e-6,
        );
        for (const panel of panels) {
          assert.ok(area(panel.shape!) > 0);
          assert.ok(
            panel.shape!.every(
              ([x, y]) =>
                Number.isFinite(x) &&
                Number.isFinite(y) &&
                x >= 30 - 1e-7 &&
                y >= 30 - 1e-7 &&
                x <= width - 30 + 1e-7 &&
                y <= height - 30 + 1e-7,
            ),
          );
        }
        assert.equal(layoutPanels(tree, width, height, 30).length, count);
      }
});

test("bleed only expands outside-facing edges and internal splits do not change requested panel count", () => {
  const normal = layoutPanels(
    generatePanelSkeleton({ ...options, count: 1, rows: 1 }),
    565,
    800,
    12,
  )[0];
  const bleed = layoutPanels(
    generatePanelSkeleton({ ...options, count: 1, rows: 1, bleed: 100 }),
    565,
    800,
    12,
  )[0];
  assert.deepEqual(
    [normal.x, normal.y, normal.w, normal.h],
    [30, 30, 505, 740],
  );
  assert.deepEqual([bleed.x, bleed.y, bleed.w, bleed.h], [0, 0, 565, 800]);
  const straight = generatePanelSkeleton({ ...options, rows: 1, split: 0 });
  const split = generatePanelSkeleton({ ...options, rows: 1, split: 100 });
  assert.equal(panelCount(split), options.count);
  assert.equal(topology(straight).includes("y"), false);
  assert.ok(topology(split).includes("y"));
  const full = layoutPanels(
    generatePanelSkeleton({ ...options, bleed: 100 }),
    565,
    800,
    12,
  );
  assert.ok(full.some((panel) => panel.x === 0 || panel.y === 0));
  assert.ok(full.some((panel) => panel.x > 0 && panel.y > 0));
});

test("low mutations preserve topology while high mutations change rows and columns without losing base data", () => {
  const base = generatePanelSkeleton(options),
    snapshot = structuredClone(base);
  assert.deepEqual(generatePanelSkeleton(options), base);
  assert.deepEqual(mutatePanelSkeleton(base, "unchanged", 0), base);
  const low = mutatePanelSkeleton(base, "low", 20);
  assert.equal(topology(low), topology(base));
  assert.notDeepEqual(low, base);
  const high = Array.from({ length: 24 }, (_, i) =>
    mutatePanelSkeleton(base, `high-${i}`, 100),
  );
  assert.ok(high.some((tree) => topology(tree) !== topology(base)));
  assert.ok(high.some((tree) => panelCount(tree) !== panelCount(base)));
  for (const tree of high) {
    assert.ok(panelCount(tree) >= 1 && panelCount(tree) <= 12);
    assert.equal(layoutPanels(tree, 565, 800, 30).length, panelCount(tree));
  }
  assert.deepEqual(base, snapshot);
  const svg = panelSvg(layoutPanels(low, 800, 800, 12), 800, 800, 4, false);
  assert.ok(svg.includes("<polygon"));
  assert.equal(svg.includes("<text"), false);
  assert.equal(/NaN|Infinity/.test(svg), false);
});

test("primary-panel probability increases dominant panel area rather than just changing a label", () => {
  const average = (primary: number) =>
    Array.from({ length: 40 }, (_, i) => {
      const tree = generatePanelSkeleton({
        ...options,
        count: 3,
        rows: 3,
        primary,
        seed: `primary-${i}`,
      });
      return Math.max(
        ...layoutPanels(tree, 565, 800, 12).map((panel) => area(panel.shape!)),
      );
    }).reduce((sum, value) => sum + value, 0) / 40;
  assert.ok(average(100) > average(0) * 1.3);
});
