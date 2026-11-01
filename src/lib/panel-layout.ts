import { randomFromSeed } from "./random";
import type { Panel, LayoutOptions } from "./graphics";

type Point = [number, number];
export type PanelSkeleton =
  | { kind: "panel"; bleed: boolean }
  | {
      kind: "cut";
      axis: "x" | "y";
      ratio: number;
      tilt: number;
      first: PanelSkeleton;
      second: PanelSkeleton;
    };

export interface PanelLayoutOptions extends LayoutOptions {
  bleed?: number;
  split?: number;
  primary?: number;
}

export function panelCount(node: PanelSkeleton): number {
  return node.kind === "panel"
    ? 1
    : panelCount(node.first) + panelCount(node.second);
}

export function generatePanelSkeleton(
  options: PanelLayoutOptions,
): PanelSkeleton {
  const random = randomFromSeed(options.seed);
  const count = Math.max(1, Math.min(12, Math.round(options.count)));
  const rows = Math.max(1, Math.min(count, Math.round(options.rows)));
  const groups = Array.from({ length: rows }, () => 1);
  for (let i = rows; i < count; i++) groups[Math.floor(random() * rows)]++;
  const leaf = (): PanelSkeleton => ({
    kind: "panel",
    bleed: random() * 100 < (options.bleed ?? 0),
  });
  const cuts = (
    nodes: PanelSkeleton[],
    weights: number[],
    axis: "x" | "y",
  ): PanelSkeleton => {
    if (nodes.length === 1) return nodes[0];
    return {
      kind: "cut",
      axis,
      ratio: weights[0] / weights.reduce((sum, value) => sum + value, 0),
      tilt: ((random() - 0.5) * options.slant) / 100,
      first: nodes[0],
      second: cuts(nodes.slice(1), weights.slice(1), axis),
    };
  };
  const rowWeights = groups.map(() => 0.7 + random() * 0.6);
  const mainRow = Math.floor(random() * rows);
  const hasPrimary = random() * 100 < (options.primary ?? 0);
  if (hasPrimary) rowWeights[mainRow] *= 3;
  const nodes = groups.map((columns, row) => {
    const cells: PanelSkeleton[] = [];
    for (let i = 0; i < columns; i++) {
      if (i + 1 < columns && random() * 100 < (options.split ?? 0)) {
        cells.push({
          kind: "cut",
          axis: "y",
          ratio: 0.3 + random() * 0.4,
          tilt: ((random() - 0.5) * options.slant) / 100,
          first: leaf(),
          second: leaf(),
        });
        i++;
      } else cells.push(leaf());
    }
    const weights = cells.map(() => 0.7 + random() * 0.6);
    if (hasPrimary && row === mainRow)
      weights[Math.floor(random() * weights.length)] *= 3;
    return cuts(cells, weights, "x");
  });
  return cuts(nodes, rowWeights, "y");
}

function clip(
  points: Point[],
  normal: Point,
  distance: number,
  before: boolean,
) {
  const result: Point[] = [];
  const value = (p: Point) =>
    (p[0] * normal[0] + p[1] * normal[1] - distance) * (before ? 1 : -1);
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const va = value(a),
      vb = value(b);
    if (va <= 0) result.push(a);
    if ((va < 0 && vb > 0) || (va > 0 && vb < 0)) {
      const t = va / (va - vb);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return result;
}

export function layoutPanels(
  tree: PanelSkeleton,
  width: number,
  height: number,
  gap: number,
): Panel[] {
  const margin = Math.min(30, width * 0.1, height * 0.1);
  const panels: Panel[] = [];
  const visit = (node: PanelSkeleton, polygon: Point[]) => {
    const xs = polygon.map((p) => p[0]),
      ys = polygon.map((p) => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    if (node.kind === "panel") {
      const shape = polygon.map(([x, y]): Point =>
        node.bleed
          ? [
              Math.abs(x - margin) < 1e-6
                ? 0
                : Math.abs(x - width + margin) < 1e-6
                  ? width
                  : x,
              Math.abs(y - margin) < 1e-6
                ? 0
                : Math.abs(y - height + margin) < 1e-6
                  ? height
                  : y,
            ]
          : [x, y],
      );
      const x = Math.min(...shape.map((p) => p[0])),
        y = Math.min(...shape.map((p) => p[1]));
      panels.push({
        x,
        y,
        w: Math.max(...shape.map((p) => p[0])) - x,
        h: Math.max(...shape.map((p) => p[1])) - y,
        tilt: 0,
        shape,
      });
      return;
    }
    const vertical = node.axis === "x";
    const size = vertical ? maxX - minX : maxY - minY;
    const cross = vertical ? maxY - minY : maxX - minX;
    const ratio = Math.max(0.08, Math.min(0.92, node.ratio));
    const slope =
      node.tilt *
      Math.min(0.4, (size * Math.min(ratio, 1 - ratio)) / Math.max(1, cross));
    const length = Math.hypot(1, slope);
    const normal: Point = vertical
      ? [1 / length, slope / length]
      : [slope / length, 1 / length];
    const center: Point = vertical
      ? [minX + size * ratio, (minY + maxY) / 2]
      : [(minX + maxX) / 2, minY + size * ratio];
    const distance = center[0] * normal[0] + center[1] * normal[1];
    const halfGap = Math.min(
      Math.max(0, gap) / 2,
      size * Math.min(ratio, 1 - ratio) * 0.25,
    );
    const first = clip(polygon, normal, distance - halfGap, true);
    const second = clip(polygon, normal, distance + halfGap, false);
    if (first.length < 3 || second.length < 3) {
      visit(node.first, polygon);
      return;
    }
    if (vertical) {
      visit(node.second, second);
      visit(node.first, first);
    } else {
      visit(node.first, first);
      visit(node.second, second);
    }
  };
  visit(tree, [
    [margin, margin],
    [width - margin, margin],
    [width - margin, height - margin],
    [margin, height - margin],
  ]);
  return panels;
}

export function mutatePanelSkeleton(
  base: PanelSkeleton,
  seed: string,
  amount: number,
): PanelSkeleton {
  const random = randomFromSeed(seed),
    strength = Math.max(0, Math.min(1, amount / 100));
  if (!strength) return structuredClone(base);
  let count = panelCount(base);
  const visit = (node: PanelSkeleton, depth = 0): PanelSkeleton => {
    if (node.kind === "panel") {
      const leaf = {
        ...node,
        bleed:
          strength >= 0.35 && random() < strength * 0.2
            ? !node.bleed
            : node.bleed,
      };
      if (
        strength >= 0.35 &&
        count < 12 &&
        depth < 6 &&
        random() < strength * 0.35
      ) {
        count++;
        return {
          kind: "cut",
          axis: strength >= 0.7 && random() < 0.5 ? "y" : "x",
          ratio: 0.3 + random() * 0.4,
          tilt: (random() - 0.5) * strength,
          first: leaf,
          second: { ...leaf },
        };
      }
      return leaf;
    }
    if (strength >= 0.35 && random() < strength * 0.13) {
      const keep = random() < 0.5 ? node.first : node.second;
      count -= panelCount(node) - panelCount(keep);
      return visit(keep, depth);
    }
    return {
      ...node,
      axis:
        strength >= 0.7 && random() < strength * 0.3
          ? node.axis === "x"
            ? "y"
            : "x"
          : node.axis,
      ratio: Math.max(
        0.12,
        Math.min(0.88, node.ratio + (random() - 0.5) * strength * 0.5),
      ),
      tilt: Math.max(
        -1,
        Math.min(1, node.tilt + (random() - 0.5) * strength * 0.5),
      ),
      first: visit(node.first, depth + 1),
      second: visit(node.second, depth + 1),
    };
  };
  return visit(base);
}
