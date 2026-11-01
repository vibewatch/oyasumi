import clipping, {
  type MultiPolygon,
  type Pair,
  type Polygon,
} from "polygon-clipping";
import type { BubbleOptions } from "./graphics";
import { randomFromSeed } from "./random";

type TextBox = { x: number; y: number; textWidth: number; textHeight: number };
export type BubbleDot = {
  x: number;
  y: number;
  radius: number;
  opacity: number;
  outline?: boolean;
};
export type BubbleStyleControl = [
  keyof BubbleOptions,
  string,
  number,
  number,
  number,
];
export const bubbleStyleControls: Record<string, BubbleStyleControl[]> = {
  Cracked: [
    ["crackCount", "裂纹数量", 0, 6, 3],
    ["crackLength", "裂纹长度", 10, 100, 70],
    ["crackWidth", "裂纹宽度", 0, 100, 50],
    ["branching", "裂纹分支", 0, 100, 60],
    ["chipCount", "边缘缺口", 0, 4, 2],
  ],
  Brush: [
    ["brushWidth", "笔触宽度", 15, 100, 55],
    ["dryBrush", "飞白", 0, 100, 55],
    ["splatter", "墨点飞溅", 0, 100, 45],
    ["cornerRadius", "转角圆度", 0, 100, 8],
  ],
  Aura: [
    ["hazeSpread", "雾气扩散", 5, 100, 50],
    ["hazeDensity", "雾气密度", 10, 100, 70],
    ["grainSize", "雾气颗粒大小", 10, 100, 40],
    ["edgeRoughness", "边缘粗糙度", 0, 100, 15],
  ],
  Murmur: [
    ["hazeSpread", "雾气扩散", 5, 100, 45],
    ["hazeDensity", "雾气密度", 10, 100, 60],
    ["grainSize", "雾气颗粒大小", 10, 100, 45],
    ["edgeRoughness", "边缘粗糙度", 0, 100, 55],
  ],
  Flash: [
    ["rayCount", "闪光线数", 30, 320, 150],
    ["rayLength", "闪光线长", 10, 150, 55],
    ["rayVariation", "闪光长短变化", 0, 100, 45],
    ["rayWidth", "闪光线宽", 5, 100, 35],
    ["innerGap", "闪光内侧间距", 0, 40, 4],
  ],
  Urchin: [
    ["rayLength", "海胆线长", 10, 150, 55],
    ["innerWhite", "海胆内侧留白", 0, 90, 62],
  ],
  Sparkle: [
    ["sparkleCount", "装饰气泡数量", 8, 70, 28],
    ["sparkleSize", "装饰气泡大小", 10, 100, 45],
    ["grayBubbles", "灰色气泡比例", 0, 100, 35],
    ["starCount", "星光数量", 0, 30, 8],
  ],
  Rounded: [["cornerRadius", "转角圆度", 0, 100, 35]],
  Ellipse: [
    ["eggShape", "蛋形偏移", -50, 50, 0],
    ["squareness", "方形程度", 0, 100, 0],
  ],
  Thought: [
    ["eggShape", "蛋形偏移", -50, 50, 0],
    ["squareness", "方形程度", 0, 100, 0],
  ],
  Electronic: [["cornerReach", "电子音转角伸展", 0, 100, 28]],
  Cloud: [["shapeDepth", "云朵鼓起程度", 10, 110, 60]],
  Wave: [["shapeDepth", "波浪深度", 5, 100, 40]],
  Tremble: [["shapeDepth", "锯齿深度", 2, 40, 10]],
};
const polygon = (points: Pair[]): Polygon => [[...points, points[0]]];
const circle = (x: number, y: number, radius: number): Polygon =>
  polygon(
    Array.from({ length: 16 }, (_, i) => [
      x + Math.cos((i * Math.PI) / 8) * radius,
      y + Math.sin((i * Math.PI) / 8) * radius,
    ]),
  );
const unionOf = (polygons: Polygon[]): MultiPolygon =>
  polygons.length ? clipping.union(polygons[0], ...polygons.slice(1)) : [];
function strip(points: Pair[], width: number): Polygon {
  const left: Pair[] = [],
    right: Pair[] = [];
  for (const [i, p] of points.entries()) {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)],
      length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      size = (width * (1 - i / points.length)) / 2,
      nx = (-(b[1] - a[1]) / length) * size,
      ny = ((b[0] - a[0]) / length) * size;
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  }
  return polygon([...left, ...right.reverse()]);
}
export function bubbleArtwork(
  options: BubbleOptions,
  body: MultiPolygon,
  contours: Pair[][],
  boxes: TextBox[],
) {
  const ink: Polygon[] = [],
    cuts: Polygon[] = [],
    fragments: Polygon[] = [],
    dots: BubbleDot[] = [];
  if (
    ![
      "Cracked",
      "Brush",
      "Aura",
      "Murmur",
      "Flash",
      "Urchin",
      "Sparkle",
    ].includes(options.type) &&
    !options.focusLines
  )
    return { body, ink: [] as MultiPolygon, dots };
  const protectedText = unionOf(
    boxes.map((box) =>
      polygon([
        [box.x - box.textWidth / 2 - 2, box.y - box.textHeight / 2 - 2],
        [box.x + box.textWidth / 2 + 2, box.y - box.textHeight / 2 - 2],
        [box.x + box.textWidth / 2 + 2, box.y + box.textHeight / 2 + 2],
        [box.x - box.textWidth / 2 - 2, box.y + box.textHeight / 2 + 2],
      ]),
    ),
  );
  for (const [index, contour] of contours.entries()) {
    const random = randomFromSeed(`${options.seed}-art-${index}`),
      box = boxes[index],
      cx = box.x - (options.textX ?? 0),
      cy = box.y - (options.textY ?? 0);
    const edge = (fraction: number) => {
      const position = (((fraction % 1) + 1) % 1) * contour.length,
        i = Math.floor(position),
        t = position - i,
        a = contour[i],
        b = contour[(i + 1) % contour.length];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as Pair;
    };
    const radial = (p: Pair) => {
      const r = Math.hypot(p[0] - cx, p[1] - cy) || 1;
      return { x: (p[0] - cx) / r, y: (p[1] - cy) / r, r };
    };
    if (options.type === "Cracked") {
      for (let i = 0; i < (options.crackCount ?? 3); i++) {
        const p = edge(
            (i + random() * 0.6) / Math.max(1, options.crackCount ?? 3),
          ),
          unit = radial(p),
          depth = (unit.r * 0.5 * (options.crackLength ?? 70)) / 100,
          width = 0.5 + (options.crackWidth ?? 50) * 0.075;
        const line: Pair[] = Array.from({ length: 6 }, (_, j) => {
          const distance = 6 - ((depth + 6) * j) / 5,
            jitter = j && j < 5 ? (random() - 0.5) * depth * 0.2 : 0;
          return [
            p[0] + unit.x * distance - unit.y * jitter,
            p[1] + unit.y * distance + unit.x * jitter,
          ];
        });
        cuts.push(strip(line, width));
        for (let j = 0; j < 2; j++)
          if (random() < (options.branching ?? 60) / 100) {
            const start = line[2 + j],
              side = j ? 1 : -1;
            cuts.push(
              strip(
                [
                  start,
                  [
                    start[0] -
                      unit.x * depth * 0.15 -
                      unit.y * depth * 0.22 * side,
                    start[1] -
                      unit.y * depth * 0.15 +
                      unit.x * depth * 0.22 * side,
                  ],
                ],
                width * 0.55,
              ),
            );
          }
      }
      for (let i = 0; i < (options.chipCount ?? 2); i++) {
        const fraction = random(),
          p = edge(fraction),
          unit = radial(p),
          size = 0.009 + random() * 0.012;
        const cut = polygon([
          edge(fraction - size),
          [p[0] + unit.x * 15, p[1] + unit.y * 15],
          edge(fraction + size),
          [p[0] - unit.x * unit.r * 0.12, p[1] - unit.y * unit.r * 0.12],
        ]);
        cuts.push(cut);
        const piece = clipping.intersection(body, cut);
        fragments.push(
          ...piece.map((shape) =>
            shape.map((ring) =>
              ring.map(
                ([x, y]) =>
                  [
                    x + unit.x * (unit.r * 0.16 + 10),
                    y + unit.y * (unit.r * 0.16 + 10) + 5,
                  ] as Pair,
              ),
            ),
          ),
        );
      }
    } else if (options.type === "Brush") {
      const width =
          Math.max(0.5, options.stroke) *
          (0.9 + (options.brushWidth ?? 55) * 0.04),
        outer: Pair[] = [],
        inner: Pair[] = [];
      for (const p of contour) {
        const unit = radial(p),
          amount = width * (0.3 + random() * 0.7);
        outer.push([p[0] + unit.x * amount, p[1] + unit.y * amount]);
        inner.push([p[0] - unit.x * amount, p[1] - unit.y * amount]);
      }
      let ring = clipping.difference(polygon(outer), polygon(inner));
      const dry: Polygon[] = [];
      for (let i = 0; i < Math.round((options.dryBrush ?? 55) * 0.45); i++) {
        const p = edge(random()),
          unit = radial(p),
          length = 3 + random() * width * 2,
          offset = (random() - 0.5) * width,
          a: Pair = [p[0] + unit.x * offset, p[1] + unit.y * offset];
        dry.push(
          strip(
            [a, [a[0] - unit.y * length, a[1] + unit.x * length]],
            0.3 + random() * 1.5,
          ),
        );
      }
      if (dry.length) ring = clipping.difference(ring, unionOf(dry));
      ink.push(...ring);
      for (let i = 0; i < Math.round((options.splatter ?? 45) * 0.4); i++) {
        const p = edge(random()),
          unit = radial(p),
          distance = width * (1 + random() * 2);
        ink.push(
          circle(
            p[0] + unit.x * distance,
            p[1] + unit.y * distance,
            0.5 + random() * Math.min(4, width * 0.3),
          ),
        );
      }
    } else if (["Aura", "Murmur"].includes(options.type)) {
      const spread =
        (options.hazeSpread ?? (options.type === "Aura" ? 50 : 45)) * 0.6;
      for (
        let i = 0;
        i <
        Math.round(
          (options.hazeDensity ?? (options.type === "Aura" ? 70 : 60)) * 5,
        );
        i++
      ) {
        const p = edge(random()),
          unit = radial(p),
          distance = random() ** 2 * spread - 2,
          radius =
            (0.3 + (options.grainSize ?? 40) * 0.035) * (0.3 + random() * 0.7);
        dots.push({
          x: p[0] + unit.x * distance,
          y: p[1] + unit.y * distance,
          radius,
          opacity: Math.max(
            0.06,
            (0.2 + random() * 0.8) * (1 - Math.max(0, distance) / (spread + 1)),
          ),
        });
      }
    } else if (["Flash", "Urchin"].includes(options.type)) {
      const count =
        options.type === "Flash"
          ? (options.rayCount ?? 150)
          : (options.pointCount ?? 100);
      for (let i = 0; i < count; i++) {
        const p = edge((i + (random() - 0.5) * 0.5) / count),
          unit = radial(p),
          gap =
            options.type === "Flash"
              ? (options.innerGap ?? 4)
              : -unit.r * (1 - (options.innerWhite ?? 62) / 100),
          length =
            (options.rayLength ?? 55) *
            (0.7 + ((random() - 0.5) * (options.rayVariation ?? 45)) / 100),
          width = Math.max(
            0.3,
            options.stroke * 0.15 + (options.rayWidth ?? 35) * 0.045,
          ),
          start: Pair = [p[0] + unit.x * gap, p[1] + unit.y * gap],
          end: Pair = [p[0] + unit.x * length, p[1] + unit.y * length];
        ink.push(
          polygon([
            start,
            [end[0] - unit.y * width, end[1] + unit.x * width],
            [end[0] + unit.y * width, end[1] - unit.x * width],
          ]),
        );
      }
      if (options.type === "Urchin" && (options.innerWhite ?? 62) < 25)
        ink.push(...body);
    } else if (options.type === "Sparkle") {
      for (let i = 0; i < (options.sparkleCount ?? 28); i++) {
        const p = edge(random()),
          unit = radial(p),
          radius =
            (2 + (options.sparkleSize ?? 45) * 0.12) * (0.4 + random() * 0.8),
          distance = radius * (1 + random() * 2);
        dots.push({
          x: p[0] + unit.x * distance,
          y: p[1] + unit.y * distance,
          radius,
          opacity: random() < (options.grayBubbles ?? 35) / 100 ? 0.35 : 1,
          outline: true,
        });
      }
      for (let i = 0; i < (options.starCount ?? 8); i++) {
        const p = edge(random()),
          unit = radial(p),
          radius = 4 + random() * 8,
          x = p[0] + unit.x * radius * 3,
          y = p[1] + unit.y * radius * 3;
        ink.push(
          polygon(
            Array.from({ length: 8 }, (_, j) => {
              const r = j % 2 ? radius * 0.2 : radius;
              return [
                x + Math.cos((j * Math.PI) / 4) * r,
                y + Math.sin((j * Math.PI) / 4) * r,
              ];
            }),
          ),
        );
      }
    }
  }
  if (options.focusLines) {
    for (const [index, contour] of contours.entries()) {
      const random = randomFromSeed(`${options.seed}-focus-${index}`),
        box = boxes[index],
        cx = box.x - (options.textX ?? 0),
        cy = box.y - (options.textY ?? 0),
        count = options.focusCount ?? 60;
      for (let i = 0; i < count; i++) {
        const p =
            contour[
              Math.floor(((i + random() * 0.5) / count) * contour.length) %
                contour.length
            ],
          r = Math.hypot(p[0] - cx, p[1] - cy) || 1,
          ux = (p[0] - cx) / r,
          uy = (p[1] - cy) / r,
          gap = options.focusGap ?? 15,
          length = (options.focusLength ?? 60) * (0.6 + random() * 0.8),
          width = (options.focusWidth ?? 20) * 0.05;
        const start: Pair = [p[0] + ux * gap, p[1] + uy * gap],
          end: Pair = [p[0] + ux * (gap + length), p[1] + uy * (gap + length)];
        ink.push(
          polygon([
            start,
            [end[0] - uy * width, end[1] + ux * width],
            [end[0] + uy * width, end[1] - ux * width],
          ]),
        );
      }
    }
  }
  if (cuts.length)
    body = clipping.difference(
      body,
      clipping.difference(unionOf(cuts), protectedText),
    );
  if (fragments.length) body = clipping.union(body, ...fragments);
  let artwork = unionOf(ink);
  if (
    !(options.type === "Urchin" && (options.innerWhite ?? 62) < 25) &&
    artwork.length
  )
    artwork = clipping.difference(artwork, protectedText);
  return { body, ink: artwork, dots };
}
export function bubblePolygonPath(
  polygons: MultiPolygon,
  rounds: { x: number; y: number; radius: number; reach: number }[] = [],
) {
  return polygons
    .map((shape) =>
      shape
        .map((ring) => {
          if (!rounds.length)
            return `M${ring.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L")}Z`;
          const vertices = ring.slice(0, -1),
            format = (p: Pair) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
          return (
            vertices
              .map((p, i) => {
                const before =
                    vertices[(i + vertices.length - 1) % vertices.length],
                  next = vertices[(i + 1) % vertices.length],
                  a = Math.hypot(before[0] - p[0], before[1] - p[1]),
                  b = Math.hypot(next[0] - p[0], next[1] - p[1]),
                  radius = Math.max(
                    0,
                    ...rounds
                      .filter(
                        (round) =>
                          Math.hypot(p[0] - round.x, p[1] - round.y) <=
                          round.reach,
                      )
                      .map((round) => round.radius),
                  ),
                  distance = Math.min(radius, a * 0.45, b * 0.45),
                  start: Pair = a
                    ? [
                        p[0] + ((before[0] - p[0]) * distance) / a,
                        p[1] + ((before[1] - p[1]) * distance) / a,
                      ]
                    : p,
                  end: Pair = b
                    ? [
                        p[0] + ((next[0] - p[0]) * distance) / b,
                        p[1] + ((next[1] - p[1]) * distance) / b,
                      ]
                    : p;
                return `${i ? "L" : "M"}${format(start)}${distance ? `Q${format(p)} ${format(end)}` : ""}`;
              })
              .join("") + "Z"
          );
        })
        .join(""),
    )
    .join("");
}
