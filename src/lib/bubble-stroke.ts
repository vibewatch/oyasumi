import type { MultiPolygon, Pair } from "polygon-clipping";
import type { BubbleOptions } from "./graphics";
import { bubblePolygonPath } from "./bubble-artwork";
import { randomFromSeed } from "./random";

export const bubbleLineStyles = [
  { value: "solid", label: "实线" },
  { value: "dashed", label: "虚线" },
  { value: "dotted", label: "点线" },
  { value: "double", label: "双线" },
  { value: "tapered", label: "笔压线" },
  { value: "handdrawn", label: "手绘线" },
  { value: "brush", label: "毛笔线" },
] as const;

function pathPoints(path: string) {
  const tokens = path.match(/[MLQZ]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) ?? [],
    rings: Pair[][] = [];
  let points: Pair[] = [];
  for (let i = 0; i < tokens.length;) {
    const command = tokens[i++];
    if (command === "Z") {
      if (points.length) rings.push(points);
      points = [];
      continue;
    }
    const next: Pair = [Number(tokens[i++]), Number(tokens[i++])];
    if (command === "Q") {
      const end: Pair = [Number(tokens[i++]), Number(tokens[i++])],
        start = points[points.length - 1];
      for (let j = 1; j <= 12; j++) {
        const t = j / 12;
        points.push([
          (1 - t) ** 2 * start[0] + 2 * (1 - t) * t * next[0] + t * t * end[0],
          (1 - t) ** 2 * start[1] + 2 * (1 - t) * t * next[1] + t * t * end[1],
        ]);
      }
    } else points.push(next);
  }
  if (points.length) rings.push(points);
  return rings;
}

export function bubbleStrokeGeometry(
  options: BubbleOptions,
  path: string,
  tails: string[],
) {
  const polygons: MultiPolygon = [];
  if (
    !options.stroke ||
    !["double", "tapered", "handdrawn", "brush"].includes(
      options.lineStyle ?? "",
    )
  )
    return { polygons, path: "" };
  const strength = (options.strokePressure ?? 55) / 100,
    tau = Math.PI * 2;
  const add = (points: Pair[], closed: boolean, index: number) => {
    if (points.length < 2) return;
    const random = randomFromSeed(
        `${options.strokeSeed ?? options.seed}-stroke-${index}`,
      ),
      phase = random() * tau,
      phase2 = random() * tau,
      distance = [0];
    for (let i = 1; i < points.length; i++)
      distance.push(
        distance[i - 1] +
          Math.hypot(
            points[i][0] - points[i - 1][0],
            points[i][1] - points[i - 1][1],
          ),
      );
    const total =
      distance[distance.length - 1] +
      (closed
        ? Math.hypot(
            points[0][0] - points[points.length - 1][0],
            points[0][1] - points[points.length - 1][1],
          )
        : 0);
    for (const side of options.lineStyle === "double" ? [-1, 1] : [0]) {
      const outer: Pair[] = [],
        inner: Pair[] = [];
      for (const [i, point] of points.entries()) {
        const before =
            points[
              closed
                ? (i + points.length - 1) % points.length
                : Math.max(0, i - 1)
            ],
          after =
            points[
              closed
                ? (i + 1) % points.length
                : Math.min(points.length - 1, i + 1)
            ],
          length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1,
          nx = -(after[1] - before[1]) / length,
          ny = (after[0] - before[0]) / length,
          t = distance[i] / (total || 1),
          pressure =
            options.lineStyle === "tapered"
              ? 1 - strength * 0.9 * Math.cos(t * tau * 2 + phase)
              : options.lineStyle === "brush"
                ? 1 +
                  strength *
                    (0.7 * Math.sin(t * tau * 3 + phase) +
                      0.22 * Math.sin(t * tau * 29 + phase2))
                : options.lineStyle === "handdrawn"
                  ? 1 + strength * 0.25 * Math.sin(t * tau * 7 + phase)
                  : 0.65,
          width = (options.stroke * pressure) / 2,
          offset =
            options.lineStyle === "double"
              ? side * options.stroke * (0.5 + strength * 0.6)
              : ["handdrawn", "brush"].includes(options.lineStyle ?? "")
                ? strength *
                  options.stroke *
                  (0.35 * Math.sin(t * tau * 11 + phase) +
                    0.15 * Math.sin(t * tau * 23 + phase2))
                : 0;
        outer.push([
          point[0] + nx * (offset + width),
          point[1] + ny * (offset + width),
        ]);
        inner.push([
          point[0] + nx * (offset - width),
          point[1] + ny * (offset - width),
        ]);
      }
      const ring = (points: Pair[]) => [...points, points[0]];
      polygons.push(
        closed
          ? [ring(outer), ring(inner.reverse())]
          : [ring([...outer, ...inner.reverse()])],
      );
    }
  };
  if (
    !["Brush", "Aura", "Murmur", "Flash", "Urchin", "Sparkle"].includes(
      options.type,
    )
  )
    pathPoints(path).forEach((points, index) => add(points, true, index));
  tails.forEach((tail, index) =>
    pathPoints(tail).forEach((points) => add(points, false, index + 100)),
  );
  return { polygons, path: bubblePolygonPath(polygons) };
}
